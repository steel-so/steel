import {
  GOAL_METRIC_KEYS,
  GOAL_METRICS,
  type GoalMetricKey,
} from '@/src/lib/crm-goals/metrics'
import type { GoalPeriodicity } from '@/src/lib/crm-goals/period'
import type { GoalPace } from '@/src/lib/crm-goals/progress'

const money = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
})
const count = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })

export function formatGoalValue(metric: GoalMetricKey, value: number): string {
  return GOAL_METRICS[metric].unit === 'money'
    ? money.format(value)
    : count.format(value)
}

export const METRIC_OPTIONS = GOAL_METRIC_KEYS.map((key) => ({
  value: key,
  label: GOAL_METRICS[key].label,
}))

export const PERIODICITY_LABELS: Record<GoalPeriodicity, string> = {
  DAILY: 'Diária',
  WEEKLY: 'Semanal',
  MONTHLY: 'Mensal',
  QUARTERLY: 'Trimestral',
  YEARLY: 'Anual',
}

export const PERIODICITY_OPTIONS = (
  Object.keys(PERIODICITY_LABELS) as GoalPeriodicity[]
).map((value) => ({ value, label: PERIODICITY_LABELS[value] }))

export function metricLabel(metric: GoalMetricKey): string {
  return GOAL_METRICS[metric].label
}

/** Bar and badge colours by pace, from the semantic palette only. */
export const PACE_BAR: Record<GoalPace, string> = {
  NOT_STARTED: 'bg-muted-foreground/40',
  DONE: 'bg-emerald-500',
  ENDED: 'bg-muted-foreground/60',
  AHEAD: 'bg-emerald-500',
  ON_TRACK: 'bg-sky-500',
  BEHIND: 'bg-amber-500',
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * ISO instant of a `YYYY-MM-DD` input in America/Sao_Paulo: local midnight,
 * or, for the end of a range, midnight of the day after (the end is exclusive).
 */
export function dateInputToIso(value: string, endOfRange: boolean): string {
  const start = new Date(`${value}T00:00:00-03:00`).getTime()
  return new Date(endOfRange ? start + DAY_MS : start).toISOString()
}

/** `YYYY-MM-DD` of an instant in America/Sao_Paulo. */
export function isoToDateInput(iso: string | null): string {
  if (!iso) return ''
  return new Date(new Date(iso).getTime() - 3 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)
}
