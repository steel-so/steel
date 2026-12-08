export type EmailEngagementCounts = { delivered: number; clicked: number }

/** Click rate as a percentage with one decimal; `null` when nothing was delivered. */
export function clickRatePercent(counts: EmailEngagementCounts): number | null {
  if (counts.delivered <= 0) return null
  return Math.round((counts.clicked / counts.delivered) * 1000) / 10
}
