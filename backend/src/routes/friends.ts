import { Router } from 'express'
import { z } from 'zod'
import { requireUserId } from '../lib/authContext.js'
import { prisma } from '../lib/prisma.js'
import { todayInTimeZone } from '../lib/dates.js'

const router = Router()
const links = prisma.friendship
const unavailable = { message: 'Connection or shared day unavailable.' }
const key = (date: Date) => date.toISOString().slice(0, 10)
const range = (from: Date | null, to: Date | null) => from && to ? { from: key(from), to: key(to) } : null
const membership = (id: string) => [{ senderId: id }, { recipientId: id }]

router.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store')
  requireUserId()
  next()
})

router.post('/', async (req, res) => {
  const senderId = requireUserId()
  const email = z.string().trim().email().safeParse(req.body?.email)
  if (!email.success) return res.status(400).json({ message: 'Enter a valid email.' })
  const peer = await prisma.user.findUnique({ where: { email: email.data.toLowerCase() }, select: { id: true } })
  if (peer?.id === senderId) return res.status(400).json({ message: 'Choose another account.' })
  if (peer) await links.createMany({ data: [{ senderId, recipientId: peer.id, invitedEmail: email.data.toLowerCase() }], skipDuplicates: true })
  res.sendStatus(202)
})

router.get('/', async (_req, res) => {
  const me = requireUserId()
  const profile = { select: { displayName: true, email: true } }
  const rows = await links.findMany({
    where: { OR: membership(me) }, include: { sender: profile, recipient: profile }, orderBy: { id: 'desc' }
  })
  res.json(rows.map(row => {
    const sent = row.senderId === me
    if (sent && !row.accepted) return { id: row.id, state: 'sent', email: row.invitedEmail }
    const peer = sent ? row.recipient : row.sender
    const base = { id: row.id, name: peer.displayName, email: sent ? row.invitedEmail : peer.email }
    if (!row.accepted) return { ...base, state: 'received' }
    const seen = sent ? row.recipientSeen : row.senderSeen
    const status = sent ? row.recipientStatus : row.senderStatus
    return {
      ...base, state: 'accepted',
      sharedDates: sent ? range(row.senderFrom, row.senderTo) : range(row.recipientFrom, row.recipientTo),
      viewDates: sent ? range(row.recipientFrom, row.recipientTo) : range(row.senderFrom, row.senderTo),
      shareDetails: sent ? row.senderDetails : row.recipientDetails,
      shareDay: sent ? row.senderDay : row.recipientDay,
      shareStatus: sent ? row.senderStatus : row.recipientStatus,
      canView: sent ? row.recipientDay : row.senderDay,
      active: status ? !!seen && seen.getTime() > Date.now() - 90000 : undefined
    }
  }))
})

router.post('/presence', async (_req, res) => {
  const me = requireUserId()
  const now = new Date()
  await prisma.$transaction([
    links.updateMany({ where: { accepted: true, senderId: me, senderStatus: true }, data: { senderSeen: now } }),
    links.updateMany({ where: { accepted: true, recipientId: me, recipientStatus: true }, data: { recipientSeen: now } })
  ])
  res.sendStatus(204)
})

router.post('/:id/accept', async (req, res) => {
  const result = await links.updateMany({
    where: { id: req.params.id, recipientId: requireUserId(), accepted: false }, data: { accepted: true }
  })
  if (!result.count) return res.status(404).json(unavailable)
  res.sendStatus(204)
})

router.delete('/:id', async (req, res) => {
  const result = await links.deleteMany({ where: { id: req.params.id, OR: membership(requireUserId()) } })
  if (!result.count) return res.status(404).json(unavailable)
  res.sendStatus(204)
})

const calendarKey = z.iso.date().refine(value => !value.startsWith('0000'))
const setting = z.discriminatedUnion('field', [
  z.strictObject({ field: z.literal('status'), enabled: z.boolean() }),
  z.strictObject({ field: z.literal('day'), enabled: z.boolean(),
    details: z.boolean().optional(),
    dates: z.strictObject({ from: calendarKey, to: calendarKey }).optional()
  }).refine(({ enabled, dates }) => !dates || (enabled && dates.from <= dates.to))
])
router.patch('/:id', async (req, res) => {
  const parsed = setting.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Choose one sharing setting.' })
  const { field, enabled } = parsed.data
  const me = requireUserId()
  const where = { id: req.params.id, accepted: true }
  const dates = field === 'day' && parsed.data.dates
  const details = field === 'day' && enabled && !!parsed.data.details
  const from = dates ? new Date(dates.from) : null
  const to = dates ? new Date(dates.to) : null
  const seen = enabled ? new Date() : null
  const [sent, received] = await prisma.$transaction([
    links.updateMany({ where: { ...where, senderId: me },
      data: field === 'day' ? { senderDay: enabled, senderDetails: details, senderFrom: from, senderTo: to } : { senderStatus: enabled, senderSeen: seen } }),
    links.updateMany({ where: { ...where, recipientId: me },
      data: field === 'day' ? { recipientDay: enabled, recipientDetails: details, recipientFrom: from, recipientTo: to } : { recipientStatus: enabled, recipientSeen: seen } })
  ])
  if (!sent.count && !received.count) return res.status(404).json(unavailable)
  res.sendStatus(204)
})

router.get(['/:id/today', '/:id/days/:date'], async (req, res) => {
  const requested = req.params.date as string | undefined
  if (requested && !calendarKey.safeParse(requested).success) return res.status(404).json(unavailable)
  const me = requireUserId()
  const where = { id: String(req.params.id), accepted: true, OR: [
    { senderId: me, recipientDay: true }, { recipientId: me, senderDay: true }
  ] }
  const profile = { select: { id: true, timeZone: true } }
  async function authorizedDay() {
    const link = await links.findFirst({ where, include: { sender: profile, recipient: profile } })
    if (!link) return
    const sent = link.sender.id === me
    const owner = sent ? link.recipient : link.sender
    const dates = sent ? range(link.recipientFrom, link.recipientTo) : range(link.senderFrom, link.senderTo)
    const today = key(todayInTimeZone(owner.timeZone))
    const day = requested ?? today
    if (dates ? day < dates.from || day > dates.to : day !== today) return
    return { userId: owner.id, date: new Date(day), details: sent ? link.recipientDetails : link.senderDetails }
  }
  const log = await authorizedDay()
  if (!log) return res.status(404).json(unavailable)
  const { userId, date, details } = log
  const blocks = await prisma.hourlyBlock.findMany({
    where: { dailyLog: { userId, date } },
    select: { hourIndex: true, activity: true, plannedTask: details, distraction: details, customDistraction: details,
      category: { select: { name: true, userId: true } } },
    orderBy: { hourIndex: 'asc' }
  })
  const totals = new Map<string, number>()
  const activities = blocks.flatMap(({ hourIndex, activity, category, plannedTask, distraction, customDistraction }) => {
    const name = category && (category.userId === null || category.userId === userId) ? category.name : null
    if (!name && !activity && !(details && (plannedTask || distraction !== 'NONE'))) return []
    if (name || activity) {
      const key = name ?? 'Uncategorized'
      totals.set(key, (totals.get(key) ?? 0) + 1)
    }
    return [{ hourIndex, activity, category: name, ...(details ? {
      plannedTask, distraction, customDistraction: distraction === 'OTHER' ? customDistraction : null
    } : {}) }]
  })
  // Recheck consent and the owner's calendar day after reading the log.
  const current = await authorizedDay()
  if (!current || current.userId !== userId || current.details !== details || +current.date !== +date) return res.status(404).json(unavailable)
  res.json({ date: date.toISOString().slice(0, 10), activities, hours: Object.fromEntries(totals) })
})

export default router
