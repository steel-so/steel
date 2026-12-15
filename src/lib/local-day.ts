/** Zone used when a workspace has no zone of its own (Brazil's default). */
export const DEFAULT_LOCAL_DAY_TIMEZONE = 'America/Sao_Paulo'

/**
 * Calendar day (`yyyy-MM-dd`) of `at` in the IANA zone `timeZone`. An unknown
 * zone falls back to the default one instead of throwing, so a bad setting
 * never stops an inbound message from being processed.
 */
export function localDayKey(
  at: Date,
  timeZone: string | null | undefined,
): string {
  for (const zone of [timeZone, DEFAULT_LOCAL_DAY_TIMEZONE]) {
    if (!zone) continue
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(at)
    } catch {
      // invalid zone: try the default
    }
  }
  return at.toISOString().slice(0, 10)
}
