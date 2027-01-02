import { CategoryGroup, type HourlyBlock } from '../generated/prisma/client.js'
import { getLocalProfile } from '../lib/localProfile.js'
import { prisma } from '../lib/prisma.js'
import { getUserCategories } from './categories.js'
import { categoryHours, distractionHours, isPhoneUse, isPlanComplete, isOptionalPlan, roundHours } from './timeRules.js'

type BlockWithCategory = HourlyBlock & { category: { name: string; group: CategoryGroup } | null }

function startOfDay(value: Date) {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()))
}

function addDays(date: Date, days: number) {
  const next = new Date(date)
  next.setUTCDate(next.getUTCDate() + days)
  return next
}

function hoursForGroups(blocks: BlockWithCategory[], categories: string[]) {
  return roundHours(blocks.reduce((sum, block) => sum + categories.reduce((subtotal, category) => subtotal + categoryHours(block, category), 0), 0))
}

function change(current: number, previous: number) {
  if (previous === 0) return null
  return Number((((current - previous) / previous) * 100).toFixed(1))
}

export async function getDashboard(date = new Date()) {
  const profile = await getLocalProfile()
  const selectedDay = startOfDay(date)
  const yesterday = addDays(selectedDay, -1)
  const mondayOffset = (selectedDay.getUTCDay() + 6) % 7
  const weekStart = addDays(selectedDay, -mondayOffset)
  const elapsedDays = mondayOffset + 1
  const previousStart = addDays(weekStart, -elapsedDays)
  const insightStart = addDays(selectedDay, -6)
  const readStart = previousStart < insightStart ? previousStart : insightStart
  const [categories, dayLogs, challenge] = await Promise.all([
    getUserCategories(profile.id, profile.categoriesInitialized),
    prisma.dailyLog.findMany({
      where: { userId: profile.id, date: { gte: readStart, lte: selectedDay } },
      include: { hourlyBlocks: { include: { category: true } } },
    }),
    prisma.challenge.findFirst({
      where: { userId: profile.id }, orderBy: { startDate: 'desc' }, select: { targetDays: true, days: { select: { date: true } } },
    }),
  ])
  const todayBlocks = (dayLogs.find((log) => log.date.getTime() === selectedDay.getTime())?.hourlyBlocks ?? []) as BlockWithCategory[]
  const yesterdayBlocks = (dayLogs.find((log) => log.date.getTime() === yesterday.getTime())?.hourlyBlocks ?? []) as BlockWithCategory[]
  const cardGroups = categories.map(category => category.name)

  const cards = cardGroups.map((name) => {
    const hours = hoursForGroups(todayBlocks, [name])
    const previousHours = hoursForGroups(yesterdayBlocks, [name])
    return { name, hours, dayPercentage: Number(((hours / 24) * 100).toFixed(1)), changePercentage: change(hours, previousHours) }
  })
  const studyBreakdown = cardGroups.map((name) => ({
    name,
    hours: hoursForGroups(todayBlocks, [name]),
  })).filter((item) => item.hours > 0)

  const thisWeekBlocks = dayLogs.filter((log) => log.date >= weekStart).flatMap((log) => log.hourlyBlocks) as BlockWithCategory[]
  const previousWeekBlocks = dayLogs.filter((log) => log.date >= previousStart && log.date < weekStart).flatMap((log) => log.hourlyBlocks) as BlockWithCategory[]
  const weekly = cardGroups.map((name) => ({ name, hours: hoursForGroups(thisWeekBlocks, [name]), changePercentage: change(hoursForGroups(thisWeekBlocks, [name]), hoursForGroups(previousWeekBlocks, [name])) }))

  const filledHours = todayBlocks.filter((block) => block.categoryId).length
  const completedDays = new Set(challenge?.days.map((day) => day.date.toISOString().slice(0, 10)) ?? []).size
  const targetDays = challenge?.targetDays ?? 100

  const planned = todayBlocks.filter(block => !isOptionalPlan(block.plannedTask))
  const planComplete = planned.filter(isPlanComplete).length
  const distractedHours = roundHours(todayBlocks.reduce((sum, block) => sum + distractionHours(block), 0))
  const recentBlocks = dayLogs.filter(log => log.date >= insightStart).flatMap(log => log.hourlyBlocks) as BlockWithCategory[]
  const recentRecorded = recentBlocks.filter(block => block.categoryId)
  let recentInsight = { level: 'Not enough data yet', insight: 'Record more completed hours before drawing a pattern.', recommendation: 'Keep filling the Daily Log for a few more days.' }
  if (recentRecorded.length >= 12) {
    const latePhone = recentBlocks.filter(block => block.hourIndex >= 21 && isPhoneUse(block))
    const recentPlanned = recentRecorded.filter(block => block.plannedTask)
    const recentCompleted = recentPlanned.filter(block => { const category = block.category?.name.toLowerCase() ?? ''; const task = block.plannedTask!.toLowerCase(); return category && (task.includes(category) || category.includes(task)) })
    if (latePhone.length >= 3) recentInsight = { level: latePhone.length >= 5 ? 'Recurring pattern' : 'Early pattern detected', insight: `${latePhone.length} recorded Phone/YouTube blocks occurred between 9 PM and midnight in the last 7 days.`, recommendation: 'Try a small evening wind-down experiment and compare how it affects your sleep and focus.' }
    else if (recentPlanned.length >= 4 && recentCompleted.length / recentPlanned.length < .6) recentInsight = { level: 'Early pattern detected', insight: `You completed ${recentCompleted.length} of ${recentPlanned.length} recorded planned blocks this week.`, recommendation: 'Plan one small, specific focus block for tomorrow and review it afterward.' }
    else recentInsight = { level: 'Early pattern detected', insight: `You have ${recentRecorded.length} recorded hourly blocks across the last 7 days.`, recommendation: 'Keep logging consistently to make comparisons more useful.' }
  }
  return { date: selectedDay.toISOString().slice(0, 10), cards, studyBreakdown, weekly, insight: recentInsight.insight, insightLevel: recentInsight.level, recommendation: recentInsight.recommendation, celebration: filledHours >= 18 ? 'Wow — you did it. See you tomorrow.' : null, daily: { planned: planned.length, complete: planComplete, distractionHours: distractedHours, loggedHours: roundHours(todayBlocks.reduce((sum, block) => sum + (block.category ? 1 : 0), 0)) }, challenge: { completedDays, targetDays, percentage: Number(((completedDays / targetDays) * 100).toFixed(0)) } }
}
