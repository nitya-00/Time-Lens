export type Distraction = 'NONE' | 'PHONE' | 'YOUTUBE' | 'FRIENDS' | 'UNEXPECTED_WORK' | 'TIRED' | 'PROCRASTINATION' | 'OTHER'

const legacyDistractionLabels: Record<Exclude<Distraction, 'NONE' | 'OTHER'>, string> = { PHONE: 'Phone', YOUTUBE: 'YouTube', FRIENDS: 'Friends', UNEXPECTED_WORK: 'Unexpected work', TIRED: 'Tired', PROCRASTINATION: 'Procrastination' }


export function hourLabel(hour: number) {
  const format = (value: number) => {
    const suffix = value >= 12 && value < 24 ? 'PM' : 'AM'
    const normalized = value % 12 || 12
    return `${normalized} ${suffix}`
  }
  return `${format(hour)} – ${format((hour + 1) % 24)}`
}
export function distractionLabel(block: { distraction?: Distraction, customDistraction?: string | null }) {
  if (!block.distraction || block.distraction === 'NONE') return ''
  return block.customDistraction ?? (block.distraction === 'OTHER' ? 'Other' : legacyDistractionLabels[block.distraction])
}
