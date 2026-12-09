const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * Turns a `YYYY-MM-DD` picked in a date input into an ISO instant at local
 * noon, so the calendar day survives UTC conversion in any timezone up to
 * +-12h. Sending the bare string makes the server parse it as UTC midnight,
 * which reads as the previous day west of Greenwich.
 */
export function dateOnlyToIso(value: string): string | null {
  const match = DATE_ONLY.exec(value)
  if (!match) return null
  const [, year, month, day] = match
  const date = new Date(Number(year), Number(month) - 1, Number(day), 12)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}
