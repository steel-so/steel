import {
  addDayKey,
  localDayKey,
  localDayStart,
  weekStartKey,
} from '@/src/lib/productivity/period'

export const GOAL_TIME_ZONE = 'America/Sao_Paulo'

export const GOAL_PERIODICITIES = [
  'DAILY',
  'WEEKLY',
  'MONTHLY',
  'QUARTERLY',
  'YEARLY',
] as const
export type GoalPeriodicity = (typeof GOAL_PERIODICITIES)[number]

export interface GoalPeriod {
  /** Inclusive: local midnight of the first day. */
  start: Date
  /** Exclusive: local midnight of the day after the last one. */
  end: Date
}

export interface GoalPeriodSource {
  periodicity: GoalPeriodicity
  customStartsAt?: Date | null
  customEndsAt?: Date | null
}

const pad = (value: number) => String(value).padStart(2, '0')

function monthStartKey(year: number, monthIndex: number): string {
  const date = new Date(Date.UTC(year, monthIndex, 1))
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-01`
}

/**
 * The civil period of `periodicity` that contains `at`, in `timeZone`
 * (weeks start on Monday, quarters on Jan/Apr/Jul/Oct).
 */
export function periodContaining(
  periodicity: GoalPeriodicity,
  at: Date,
  timeZone: string = GOAL_TIME_ZONE,
): GoalPeriod {
  const today = localDayKey(at, timeZone)
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7)) - 1

  let startKey: string
  let endKey: string
  switch (periodicity) {
    case 'DAILY':
      startKey = today
      endKey = addDayKey(today, 1)
      break
    case 'WEEKLY':
      startKey = weekStartKey(today)
      endKey = addDayKey(startKey, 7)
      break
    case 'MONTHLY':
      startKey = monthStartKey(year, month)
      endKey = monthStartKey(year, month + 1)
      break
    case 'QUARTERLY': {
      const first = Math.floor(month / 3) * 3
      startKey = monthStartKey(year, first)
      endKey = monthStartKey(year, first + 3)
      break
    }
    case 'YEARLY':
      startKey = monthStartKey(year, 0)
      endKey = monthStartKey(year + 1, 0)
      break
  }
  return {
    start: localDayStart(startKey, timeZone),
    end: localDayStart(endKey, timeZone),
  }
}

/** The period a goal is measured in at `at` (its custom range wins). */
export function goalPeriodAt(
  goal: GoalPeriodSource,
  at: Date,
  timeZone: string = GOAL_TIME_ZONE,
): GoalPeriod {
  if (goal.customStartsAt && goal.customEndsAt) {
    return { start: goal.customStartsAt, end: goal.customEndsAt }
  }
  return periodContaining(goal.periodicity, at, timeZone)
}

/** The period right before `period` (same periodicity). */
export function previousPeriod(
  periodicity: GoalPeriodicity,
  period: GoalPeriod,
  timeZone: string = GOAL_TIME_ZONE,
): GoalPeriod {
  return periodContaining(
    periodicity,
    new Date(period.start.getTime() - 1),
    timeZone,
  )
}

/**
 * Periods of a goal that ended at or before `now`, newest first, stopping at
 * the period that holds `notBefore` (the goal's creation) and at `limit`.
 * A custom range yields at most its own period.
 */
export function closedPeriods(
  goal: GoalPeriodSource,
  now: Date,
  notBefore: Date,
  limit = 60,
  timeZone: string = GOAL_TIME_ZONE,
): GoalPeriod[] {
  if (goal.customStartsAt && goal.customEndsAt) {
    return goal.customEndsAt <= now
      ? [{ start: goal.customStartsAt, end: goal.customEndsAt }]
      : []
  }
  const result: GoalPeriod[] = []
  let cursor = previousPeriod(
    goal.periodicity,
    periodContaining(goal.periodicity, now, timeZone),
    timeZone,
  )
  while (result.length < limit && cursor.end > notBefore) {
    result.push(cursor)
    cursor = previousPeriod(goal.periodicity, cursor, timeZone)
  }
  return result
}

/** Short stable label of a period, for lists and charts (pt-BR). */
export function periodLabel(
  periodicity: GoalPeriodicity,
  period: GoalPeriod,
  timeZone: string = GOAL_TIME_ZONE,
): string {
  const startKey = localDayKey(period.start, timeZone)
  const [y, m, d] = startKey.split('-')
  switch (periodicity) {
    case 'DAILY':
      return `${d}/${m}/${y}`
    case 'WEEKLY':
      return `Semana de ${d}/${m}`
    case 'MONTHLY':
      return `${m}/${y}`
    case 'QUARTERLY':
      return `T${Math.floor((Number(m) - 1) / 3) + 1}/${y}`
    case 'YEARLY':
      return y
  }
}
