import { defaultHabitGroups, prefix, summarize, type HabitGroups } from '../services/consistency.js'
import { Router } from 'express'
import { getDashboard } from '../services/dashboard.js'
import { getPeriodAnalytics } from '../services/analytics.js'
import { getHabitAnalytics } from '../services/habits.js'
import { getLocalProfile } from '../lib/localProfile.js'
import { prisma } from '../lib/prisma.js'
import { z } from 'zod'
import { todayInTimeZone } from '../lib/dates.js'

const router = Router()

router.get('/analytics/dashboard', async (request, response, next) => {
  try {
    const rawDate = typeof request.query.date === 'string' ? request.query.date : undefined
    const date = rawDate ? new Date(`${rawDate}T00:00:00.000Z`) : todayInTimeZone((await getLocalProfile()).timeZone)
    if (Number.isNaN(date.getTime())) return response.status(400).json({ message: 'Please use a valid date.' })
    response.json(await getDashboard(date))
  } catch (error) {
    next(error)
  }
})

router.get('/analytics/habits', async (_request, response, next) => {
  try { response.json(await getHabitAnalytics()) } catch (error) { next(error) }
})
router.put('/analytics/habits/override', async (request, response, next) => {
  try { const parsed = z.object({ habit: z.enum(['phoneBeforeSleep', 'phoneAfterWaking', 'productiveDay']), date: z.string().date(), completed: z.boolean() }).parse(request.body); const profile = await getLocalProfile(); const date = new Date(`${parsed.date}T00:00:00.000Z`); await prisma.habitOverride.upsert({ where: { userId_date_habit: { userId: profile.id, date, habit: parsed.habit } }, update: { completed: parsed.completed }, create: { userId: profile.id, date, habit: parsed.habit, completed: parsed.completed } }); response.status(204).send() } catch (error) { next(error) }
})

async function consistency(userId: string, today: Date) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { consistencyHabits: true } })
  const groups = (user.consistencyHabits && typeof user.consistencyHabits === 'object' && !Array.isArray(user.consistencyHabits)
    ? user.consistencyHabits : defaultHabitGroups) as HabitGroups
  const activeKeys = Object.values(groups).flatMap(group => Object.keys(group))
  const rows = await prisma.habitOverride.findMany({
    where: { userId, completed: true, habit: { in: activeKeys.map(key => prefix + key) },
      date: { gte: new Date('2027-01-01'), lte: today } },
    select: { date: true, habit: true },
  })
  return summarize(today.toISOString().slice(0, 10), rows, groups)
}

router.get('/consistency', async (_req, res, next) => {
  try {
    const user = await getLocalProfile()
    res.json(await consistency(user.id, todayInTimeZone(user.timeZone)))
  } catch (error) { next(error) }
})

const completion = z.object({
  date: z.string().date().startsWith('2027-'),
  habit: z.string().regex(/^[a-z][a-zA-Z0-9]{0,39}$/),
  completed: z.boolean(),
})

router.put('/consistency', async (req, res, next) => {
  try {
    const input = completion.safeParse(req.body)
    const user = await getLocalProfile()
    const today = todayInTimeZone(user.timeZone)
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { consistencyHabits: true } })
    const groups = (stored.consistencyHabits && typeof stored.consistencyHabits === 'object' && !Array.isArray(stored.consistencyHabits)
      ? stored.consistencyHabits : defaultHabitGroups) as HabitGroups
    const activeKeys = Object.values(groups).flatMap(group => Object.keys(group))
    if (!input.success || new Date(input.data.date) > today)
      return res.status(400).json({message: 'Choose a valid habit and a non-future date in 2027.'})
    if (!activeKeys.includes(input.data.habit)) return res.status(400).json({message: 'That habit is not in your active trackers.'})
    const key = { userId: user.id, date: new Date(input.data.date), habit: prefix + input.data.habit }
    const completed = input.data.completed
    await prisma.habitOverride.upsert({
      where: { userId_date_habit: key }, update: { completed }, create: { ...key, completed },
    })
    res.json(await consistency(user.id, today))
  } catch (error) { next(error) }
})

router.get('/analytics/:days', async (request, response, next) => {
  try {
    const days = Number(request.params.days)
    if (!Number.isInteger(days) || days < 1 || days > 3660) return response.status(400).json({ message: 'Choose a period between 1 and 3660 days.' })
    const rawDate = typeof request.query.date === 'string' ? request.query.date : undefined
    const rawStart = typeof request.query.start === 'string' ? request.query.start : undefined
    const date = rawDate ? new Date(`${rawDate}T00:00:00.000Z`) : todayInTimeZone((await getLocalProfile()).timeZone)
    const start = rawStart ? new Date(`${rawStart}T00:00:00.000Z`) : undefined
    if (Number.isNaN(date.getTime()) || (start && Number.isNaN(start.getTime()))) return response.status(400).json({ message: 'Please use valid dates.' })
    if (start && start > date) return response.status(400).json({ message: 'Start date must be on or before end date.' })
    const periodDays = start ? Math.round((date.getTime() - start.getTime()) / 86_400_000) + 1 : days
    if (periodDays > 3660) return response.status(400).json({ message: 'Custom range cannot exceed 10 years.' })
    response.json(await getPeriodAnalytics(periodDays, date, start))
  } catch (error) {
    next(error)
  }
})

export default router
