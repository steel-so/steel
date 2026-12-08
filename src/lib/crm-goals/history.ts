export interface HistoryPoint {
  periodStart: Date
  pct: number
}

export interface Streak {
  /** Consecutive reached periods ending at the latest closed one. */
  current: number
  best: number
  reached: number
  total: number
}

export const REACHED_PCT = 100

/** Streaks over a sequence of closed periods (any order). */
export function streakOf(points: HistoryPoint[]): Streak {
  const sorted = [...points].sort(
    (a, b) => a.periodStart.getTime() - b.periodStart.getTime(),
  )
  let best = 0
  let run = 0
  let reached = 0
  for (const point of sorted) {
    if (point.pct >= REACHED_PCT) {
      run += 1
      reached += 1
      best = Math.max(best, run)
    } else {
      run = 0
    }
  }
  return { current: run, best, reached, total: sorted.length }
}

/**
 * A user's periods: when several of their goals closed on the same start, the
 * period only counts as reached if every one of them was.
 */
export function userPeriods(
  points: { periodStart: Date; pct: number }[],
): HistoryPoint[] {
  const byStart = new Map<number, number>()
  for (const point of points) {
    const key = point.periodStart.getTime()
    byStart.set(
      key,
      Math.min(byStart.get(key) ?? Number.POSITIVE_INFINITY, point.pct),
    )
  }
  return Array.from(byStart, ([start, pct]) => ({
    periodStart: new Date(start),
    pct,
  }))
}
