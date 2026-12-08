export const FOLLOW_UP_PRESETS = [
  { id: 'tomorrow', label: 'Amanhã', days: 1 },
  { id: 'in3days', label: 'Em 3 dias', days: 3 },
  { id: 'in1week', label: 'Em 1 semana', days: 7 },
] as const

export type FollowUpPresetId = (typeof FOLLOW_UP_PRESETS)[number]['id']

/** Hour of day a preset follow-up lands on, in the caller's local time. */
export const FOLLOW_UP_DEFAULT_HOUR = 9

/**
 * Due date of a quick preset: `days` calendar days after `from`, at the
 * default hour, in the timezone of `from` (the browser's local time in the UI).
 */
export function followUpDueDate(
  presetId: FollowUpPresetId,
  from: Date = new Date(),
): Date {
  const preset = FOLLOW_UP_PRESETS.find((item) => item.id === presetId)
  if (!preset) throw new Error(`Unknown follow-up preset: ${presetId}`)
  const due = new Date(from)
  due.setDate(due.getDate() + preset.days)
  due.setHours(FOLLOW_UP_DEFAULT_HOUR, 0, 0, 0)
  return due
}

/** An open follow-up whose due date has passed. */
export function isOverdueFollowUp(
  task: { kind?: string | null; status: string; dueDate: string | null },
  now: Date = new Date(),
): boolean {
  if (task.kind !== 'FOLLOW_UP') return false
  if (task.status === 'DONE' || !task.dueDate) return false
  return new Date(task.dueDate).getTime() < now.getTime()
}
