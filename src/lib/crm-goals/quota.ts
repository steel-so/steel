import { GOAL_TIME_ZONE, type GoalPeriod, periodContaining } from './period'

export type QuotaPeriodKind = 'MONTH' | 'QUARTER'

/**
 * Bounds of a legacy quota period (`2026-10` or `2026-Q4`, in
 * America/Sao_Paulo) and the periodicity of the goal that replaces it.
 * `null` when the key does not match its kind.
 */
export function quotaGoalWindow(
  kind: QuotaPeriodKind,
  periodKey: string,
): (GoalPeriod & { periodicity: 'MONTHLY' | 'QUARTERLY' }) | null {
  if (kind === 'MONTH') {
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(periodKey)
    if (!match) return null
    const period = periodContaining(
      'MONTHLY',
      new Date(`${match[1]}-${match[2]}-15T12:00:00Z`),
      GOAL_TIME_ZONE,
    )
    return { ...period, periodicity: 'MONTHLY' }
  }
  const match = /^(\d{4})-Q([1-4])$/.exec(periodKey)
  if (!match) return null
  const month = String((Number(match[2]) - 1) * 3 + 2).padStart(2, '0')
  const period = periodContaining(
    'QUARTERLY',
    new Date(`${match[1]}-${month}-15T12:00:00Z`),
    GOAL_TIME_ZONE,
  )
  return { ...period, periodicity: 'QUARTERLY' }
}
