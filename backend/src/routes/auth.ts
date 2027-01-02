import { Router, type CookieOptions } from 'express'
import { hasSession, requireUserId } from '../lib/authContext.js'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { CategoryGroup } from '../generated/prisma/client.js'
import { getLocalProfile } from '../lib/localProfile.js'
import { prisma } from '../lib/prisma.js'
import { validTimeZone } from '../lib/dates.js'
import { getUserCategories, readDistractionOptions } from '../services/categories.js'
import { defaultHabitGroups } from '../services/consistency.js'

const router = Router()
const configuredSecret = process.env.SESSION_SECRET
if (!configuredSecret) throw new Error('SESSION_SECRET is required.')
const secret: string = configuredSecret
const credentials = z.object({ email: z.string().trim().email().transform(email => email.toLowerCase()), password: z.string().min(8).max(128) })
const registerSchema = credentials.extend({ displayName: z.string().trim().min(1).max(80), timeZone: z.string().max(64).optional().refine(value => value === undefined || validTimeZone(value), { message: 'Choose a valid timezone.' }) })
const productiveDayRuleSchema = z.object({ enabled: z.boolean(), study: z.number().min(0).max(24), work: z.number().min(0).max(24), fun: z.number().min(0).max(24), health: z.number().min(0).max(24) }).refine(rule => !rule.enabled || rule.study + rule.work + rule.fun + rule.health > 0, { message: 'Add at least one required hour for a productive day.' })
const categorySchema = z.object({ name: z.string().trim().min(1).max(40), group: z.nativeEnum(CategoryGroup) })
const distractionOptionsSchema = z.object({ options: z.array(z.string().trim().min(1).max(40)).max(16).transform(options => [...new Set(options)]) })
const consistencyHabitsSchema = z.record(z.string().trim().min(1).max(40), z.record(z.string().regex(/^[a-z][a-zA-Z0-9]{0,39}$/), z.string().trim().min(1).max(60)))
  .refine(groups => Object.values(groups).reduce((count, group) => count + Object.keys(group).length, 0) >= 3, 'Keep at least three habits active.')
  .refine(groups => Object.values(groups).reduce((count, group) => count + Object.keys(group).length, 0) <= 40, 'Track up to 40 habits.')
const timeZoneSchema = z.object({ timeZone: z.string().max(64).refine(validTimeZone, { message: 'Choose a valid timezone.' }) })
const profileSchema = z.object({ displayName: z.string().trim().min(1).max(80), email: z.string().trim().email().transform(email => email.toLowerCase()), currentPassword: z.string().min(8).max(128).optional() })
const sessionMaxAge = 7 * 24 * 60 * 60 * 1000
const cookieSameSite: CookieOptions['sameSite'] = process.env.COOKIE_SAME_SITE === 'lax' ? 'lax' : process.env.NODE_ENV === 'production' ? 'none' : 'lax'
const sessionCookie: CookieOptions = { httpOnly: true, sameSite: cookieSameSite, secure: process.env.NODE_ENV === 'production', maxAge: sessionMaxAge }
const attempts = new Map<string, { count: number; resetAt: number }>()
function allowAttempt(key: string) { const now = Date.now(); const existing = attempts.get(key); if (!existing || existing.resetAt <= now) { attempts.set(key, { count: 1, resetAt: now + 15 * 60_000 }); return true }; if (existing.count >= 10) return false; existing.count++; return true }
function issue(response: any, id: string, version: number) { return response.cookie('timelens_session', jwt.sign({ sub: id, version }, secret, { expiresIn: '7d' }), sessionCookie).json({ status: 'ok' }) }

router.post('/auth/register', async (request, response, next) => { try { if (!allowAttempt(`register:${request.ip}`)) return response.status(429).json({ message: 'Too many attempts. Please wait 15 minutes and try again.' }); const parsed = registerSchema.safeParse(request.body); if (!parsed.success || bcrypt.truncates(parsed.data.password)) return response.status(400).json({ message: 'Use at most 72 password bytes. Enter your name, a valid email, and an 8-character password.' }); if (await prisma.user.findUnique({ where: { email: parsed.data.email } })) return response.status(409).json({ message: 'An account already exists for this email. Please sign in instead.' }); const user = await prisma.user.create({ data: { email: parsed.data.email, passwordHash: await bcrypt.hash(parsed.data.password, 12), displayName: parsed.data.displayName, timeZone: parsed.data.timeZone ?? 'UTC' } }); return issue(response, user.id, user.sessionVersion) } catch (error) { next(error) } })
router.post('/auth/login', async (request, response, next) => { try { const parsed = credentials.safeParse(request.body); if (!parsed.success) return response.status(400).json({ message: 'Invalid email or password.' }); const key = `login:${request.ip}:${parsed.data.email.toLowerCase()}`; if (!allowAttempt(key)) return response.status(429).json({ message: 'Too many attempts. Please wait 15 minutes and try again.' }); const user = await prisma.user.findUnique({ where: { email: parsed.data.email } }); if (!user?.passwordHash || !await bcrypt.compare(parsed.data.password, user.passwordHash)) return response.status(401).json({ message: 'Invalid email or password.' }); attempts.delete(key); return issue(response, user.id, user.sessionVersion) } catch (error) { next(error) } })
router.post('/auth/logout', (_request, response) => response.clearCookie('timelens_session', sessionCookie).json({ status: 'ok' }))
router.get('/auth/account', async (_request, response, next) => { try { const user = await getLocalProfile(); const categories = await getUserCategories(user.id, user.categoriesInitialized); response.json({ displayName: user.displayName, email: user.email ?? '', timeZone: user.timeZone, productiveDayRule: { enabled: user.productiveDayEnabled, study: user.productiveStudyHours, work: user.productiveWorkHours, fun: user.productiveFunHours, health: user.productiveHealthHours }, categories: categories.map(category => ({ id: category.id, name: category.name, group: category.group })), distractionOptions: readDistractionOptions(user.distractionOptions), consistencyHabits: user.consistencyHabits ?? defaultHabitGroups }) } catch (error) { next(error) } })
router.put('/auth/account/consistency-habits', async (request, response, next) => { try { const parsed = consistencyHabitsSchema.safeParse(request.body?.groups); if (!parsed.success) return response.status(400).json({ message: 'Keep between 3 and 40 habits, with a name and category for each.' }); const user = await getLocalProfile(); await prisma.user.update({ where: { id: user.id }, data: { consistencyHabits: parsed.data } }); response.json({ groups: parsed.data }) } catch (error) { next(error) } })
router.put('/auth/account/profile', async (request, response, next) => { try { const parsed = profileSchema.safeParse(request.body); if (!parsed.success) return response.status(400).json({ message: 'Enter a name and valid email address.' }); const user = await getLocalProfile(); const changingEmail = parsed.data.email !== (user.email ?? '').toLowerCase(); if (changingEmail) { if (!parsed.data.currentPassword || !user.passwordHash || !await bcrypt.compare(parsed.data.currentPassword, user.passwordHash)) return response.status(401).json({ message: 'Enter your current password to change your email address.' }); const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } }); if (existing && existing.id !== user.id) return response.status(409).json({ message: 'An account already exists for this email.' }) }; const updated = await prisma.user.update({ where: { id: user.id }, data: { displayName: parsed.data.displayName, email: parsed.data.email }, select: { displayName: true, email: true } }); response.json(updated) } catch (error) { next(error) } })
router.put('/auth/account/timezone', async (request, response, next) => { try { const parsed = timeZoneSchema.safeParse(request.body); if (!parsed.success) return response.status(400).json({ message: 'Choose a valid timezone.' }); const user = await getLocalProfile(); await prisma.user.update({ where: { id: user.id }, data: parsed.data }); response.json(parsed.data) } catch (error) { next(error) } })
router.put('/auth/account/productive-day', async (request, response, next) => { try { const parsed = productiveDayRuleSchema.safeParse(request.body); if (!parsed.success) return response.status(400).json({ message: 'Enter hours from 0 to 24, and add at least one requirement when this experiment is enabled.' }); const user = await getLocalProfile(); const rule = parsed.data; await prisma.user.update({ where: { id: user.id }, data: { productiveDayEnabled: rule.enabled, productiveStudyHours: rule.study, productiveWorkHours: rule.work, productiveFunHours: rule.fun, productiveHealthHours: rule.health } }); response.json({ productiveDayRule: rule }) } catch (error) { next(error) } })
router.post('/auth/account/categories', async (request, response, next) => { try { const parsed = categorySchema.safeParse(request.body); if (!parsed.success) return response.status(400).json({ message: 'Use a category name up to 40 characters.' }); const user = await getLocalProfile(); const existing = await prisma.category.findFirst({ where: { userId: user.id, name: parsed.data.name } }); if (existing?.isActive) return response.status(409).json({ message: 'You already have a category with that name.' }); const category = existing ? await prisma.category.update({ where: { id: existing.id }, data: { ...parsed.data, isActive: true } }) : await prisma.category.create({ data: { userId: user.id, ...parsed.data } }); response.status(201).json({ category }) } catch (error) { next(error) } })
router.delete('/auth/account/categories/:id', async (request, response, next) => { try { const user = await getLocalProfile(); const category = await prisma.category.findFirst({ where: { id: request.params.id, userId: user.id, isActive: true } }); if (!category) return response.status(404).json({ message: 'Category not found.' }); await prisma.category.update({ where: { id: category.id }, data: { isActive: false } }); response.status(204).end() } catch (error) { next(error) } })
router.put('/auth/account/distractions', async (request, response, next) => { try { const parsed = distractionOptionsSchema.safeParse(request.body); if (!parsed.success) return response.status(400).json({ message: 'Add up to 16 distraction names, each up to 40 characters.' }); const user = await getLocalProfile(); await prisma.user.update({ where: { id: user.id }, data: { distractionOptions: parsed.data.options } }); response.json({ distractionOptions: parsed.data.options }) } catch (error) { next(error) } })
router.get('/auth/session', (_request, response) => {
  response.json({ authenticated: hasSession() })
})

const passwordChange = z.strictObject({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(72).refine(value => !bcrypt.truncates(value) && !!value.trim()),
  confirmPassword: z.string().max(72)
}).refine(value => value.newPassword === value.confirmPassword)

router.put('/auth/account/password', async (request, response) => {
  const id = requireUserId()
  const parsed = passwordChange.safeParse(request.body)
  if (!parsed.success) return response.status(400).json({ message: 'Use at least 8 characters, at most 72 bytes, and matching passwords.' })
  const key = 'change-password:' + id
  if (!allowAttempt(key)) return response.status(429).json({ message: 'Too many attempts. Try again in 15 minutes.' })
  const { currentPassword, newPassword } = parsed.data
  const user = await prisma.user.findUniqueOrThrow({ where: { id } })
  if (!user.passwordHash || !await bcrypt.compare(currentPassword, user.passwordHash)) {
    return response.status(401).json({ message: 'Current password is incorrect.' })
  }
  if (await bcrypt.compare(newPassword, user.passwordHash)) {
    return response.status(400).json({ message: 'Choose a different password.' })
  }
  const updated = await prisma.user.updateMany({
    where: { id, passwordHash: user.passwordHash, sessionVersion: user.sessionVersion },
    data: { passwordHash: await bcrypt.hash(newPassword, 12), sessionVersion: { increment: 1 } }
  })
  if (!updated.count) return response.status(409).json({ message: 'Account changed. Please sign in again.' })
  attempts.delete(key)
  return issue(response, id, user.sessionVersion + 1)
})

export default router
