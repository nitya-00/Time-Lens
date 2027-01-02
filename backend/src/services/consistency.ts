export const groups = {
  'Career & learning': {
    github: 'GitHub contribution', article: 'Read a technical article', write: 'Write something',
    dsa: 'DSA practice', project: 'Personal project progress',
  },
  Knowledge: { book: 'Read a book', podcast: 'Listen to a podcast', learn: 'Learn something new' },
  Health: {
    workout: 'Workout / weight training', walk: 'Walk or stretch', protein: 'Eat sufficient protein',
    sugar: 'Minimize added sugar', sleep: 'Sleep on time', meditation: 'Meditation',
  },
  Discipline: {
    social: 'No social media', phone: 'Phone-free time', journal: 'Journal',
    outdoors: 'Spend time outdoors', reflect: 'Personal reflection', cleaning: 'Cleaning', houseChores: 'House chores',
  },
}
export const prefix = 'consistency2027.'
export const keys = Object.values(groups).flatMap(group => Object.keys(group))
export type HabitGroups = Record<string, Record<string, string>>
export const defaultHabitGroups = groups as HabitGroups
const calendar = Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2027, 0, i + 1)).toISOString().slice(0, 10))

export function summarize(today: string, rows: {date: Date, habit: string}[], habitGroups: HabitGroups = defaultHabitGroups) {
  const activeKeys = Object.values(habitGroups).flatMap(group => Object.keys(group))
  const byDate = new Map<string, Set<string>>()
  for (const row of rows) {
    const date = row.date.toISOString().slice(0, 10)
    const key = row.habit.slice(prefix.length)
    if (!activeKeys.includes(key)) continue
    if (!byDate.has(date)) byDate.set(date, new Set())
    byDate.get(date)!.add(key)
  }
  let achieved = 0, current = 0, longest = 0
  const days = calendar.map(date => {
    const done = date <= today ? [...(byDate.get(date) ?? [])] : []
    if (done.length >= 3) {
      achieved++
      longest = Math.max(longest, ++current)
    } else if (date < today) current = 0
    return {date, done}
  })
  return {today, groups: habitGroups, days, achieved, current, longest}
}
