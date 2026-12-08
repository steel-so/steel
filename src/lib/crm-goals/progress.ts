import type { GoalPeriod } from './period'

export type GoalPace =
  | 'NOT_STARTED'
  | 'DONE'
  | 'ENDED'
  | 'AHEAD'
  | 'ON_TRACK'
  | 'BEHIND'

export interface GoalProgress {
  target: number
  achieved: number
  /** Whole percent of the target; may pass 100. */
  pct: number
  remaining: number
  /** Share of the period already elapsed, 0-100. */
  elapsedPct: number
  msRemaining: number
  daysRemaining: number
  hoursRemaining: number
  pace: GoalPace
}

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** Whole percent of `target` reached; a zero target counts as not reached. */
export function percentOf(achieved: number, target: number): number {
  if (target <= 0) return 0
  return Math.round((achieved / target) * 100)
}

export function computeProgress(input: {
  target: number
  achieved: number
  period: GoalPeriod
  now: Date
}): GoalProgress {
  const { target, achieved, period, now } = input
  const pct = percentOf(achieved, target)
  const remaining = Math.max(Math.round((target - achieved) * 100) / 100, 0)

  const total = period.end.getTime() - period.start.getTime()
  const elapsed = Math.min(
    Math.max(now.getTime() - period.start.getTime(), 0),
    total,
  )
  const elapsedPct = total > 0 ? (elapsed / total) * 100 : 100
  const msRemaining = Math.max(period.end.getTime() - now.getTime(), 0)

  return {
    target,
    achieved,
    pct,
    remaining,
    elapsedPct: Math.round(elapsedPct * 10) / 10,
    msRemaining,
    daysRemaining: Math.floor(msRemaining / DAY_MS),
    hoursRemaining: Math.floor((msRemaining % DAY_MS) / HOUR_MS),
    pace: paceOf({ pct, elapsedPct, now, period }),
  }
}

function paceOf(input: {
  pct: number
  elapsedPct: number
  now: Date
  period: GoalPeriod
}): GoalPace {
  const { pct, elapsedPct, now, period } = input
  if (pct >= 100) return 'DONE'
  if (now < period.start) return 'NOT_STARTED'
  if (now >= period.end) return 'ENDED'
  const diff = pct - elapsedPct
  if (diff >= 10) return 'AHEAD'
  if (diff >= -15) return 'ON_TRACK'
  return 'BEHIND'
}

export const PACE_LABELS: Record<GoalPace, string> = {
  NOT_STARTED: 'Ainda não começou',
  DONE: 'Meta batida',
  ENDED: 'Encerrada',
  AHEAD: 'Adiantado',
  ON_TRACK: 'No ritmo',
  BEHIND: 'Atrasado',
}

/** "3 dias", "5 horas", "menos de 1 hora" or "Encerrada". */
export function formatTimeRemaining(msRemaining: number): string {
  if (msRemaining <= 0) return 'Encerrada'
  const days = Math.floor(msRemaining / DAY_MS)
  if (days >= 1) return `${days} ${days === 1 ? 'dia' : 'dias'}`
  const hours = Math.floor(msRemaining / HOUR_MS)
  if (hours >= 1) return `${hours} ${hours === 1 ? 'hora' : 'horas'}`
  return 'menos de 1 hora'
}
