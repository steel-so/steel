export interface DurationSummary {
  mean: number
  median: number
  count: number
}

export const round = (value: number, digits = 2): number => {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function secondsBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 1000)
}

/** Mean and median of the usable (finite, non-negative) values; null when none. */
export function summarize(values: readonly number[]): DurationSummary | null {
  const usable = values.filter((value) => Number.isFinite(value) && value >= 0)
  if (usable.length === 0) return null
  const sorted = [...usable].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const median =
    sorted.length % 2 === 1
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2
  const sum = sorted.reduce((total, value) => total + value, 0)
  return {
    mean: Math.round(sum / sorted.length),
    median: Math.round(median),
    count: sorted.length,
  }
}

export const RATIO_DIGITS = 4

/** `part / whole` as a 0-1 ratio (0.25 is 25%, the report `percent` contract) with four decimals; null without a whole. */
export function ratio(part: number, whole: number): number | null {
  if (whole <= 0) return null
  return round(part / whole, RATIO_DIGITS)
}

export function mean(values: readonly number[], digits = 2): number | null {
  if (values.length === 0) return null
  return round(
    values.reduce((total, value) => total + value, 0) / values.length,
    digits,
  )
}
