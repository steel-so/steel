import { GOAL_METRICS, type GoalMetricKey } from './metrics'
import type { GoalPeriodicity } from './period'
import { formatTimeRemaining } from './progress'

export const DEFAULT_GOAL_ALERT_THRESHOLDS = [50, 80, 100] as const

/** `threshold` stored on `CrmGoalAlert` for the at-risk alert. */
export const AT_RISK_THRESHOLD = 0

/** At risk: under this share of the time left and under `AT_RISK_MAX_PCT`. */
export const AT_RISK_TIME_LEFT_PCT = 20
export const AT_RISK_MAX_PCT = 50

const brl = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 2,
})

export function pluralize(
  count: number,
  singular: string,
  plural: string,
): string {
  return `${count} ${count === 1 ? singular : plural}`
}

/** "a", "a e b", "a, b e c". */
export function joinList(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`
}

/** What is missing on one goal: "2 propostas", "1 reunião", "R$ 500,00 em vendas". */
export function formatRemaining(metric: GoalMetricKey, remaining: number) {
  const def = GOAL_METRICS[metric]
  if (def.unit === 'money') return `${brl.format(remaining)} ${def.moneySuffix}`
  return pluralize(Math.ceil(remaining), def.singular, def.plural)
}

const PERIODICITY_ADJECTIVE: Record<GoalPeriodicity, string> = {
  DAILY: 'diária',
  WEEKLY: 'semanal',
  MONTHLY: 'mensal',
  QUARTERLY: 'trimestral',
  YEARLY: 'anual',
}

export interface UnmetGoal {
  metric: GoalMetricKey
  remaining: number
}

/** "Faltam 2 propostas e 1 reunião" / "Falta 1 proposta". */
export function remainingSentence(unmet: UnmetGoal[]): string {
  const open = unmet.filter((goal) => goal.remaining > 0)
  if (open.length === 0) return ''
  const items = open.map((goal) => formatRemaining(goal.metric, goal.remaining))
  const single =
    open.length === 1 &&
    GOAL_METRICS[open[0].metric].unit === 'count' &&
    Math.ceil(open[0].remaining) === 1
  return `${single ? 'Falta' : 'Faltam'} ${joinList(items)} para concluir`
}

export interface GoalAlertSubject {
  periodicity: GoalPeriodicity
  custom: boolean
  /** Team name for a team goal, otherwise null. */
  teamName: string | null
}

function goalNoun(subject: GoalAlertSubject): string {
  return subject.custom
    ? 'meta do período'
    : `meta ${PERIODICITY_ADJECTIVE[subject.periodicity]}`
}

export interface GoalAlertText {
  title: string
  body: string
}

export function progressAlertText(input: {
  subject: GoalAlertSubject
  threshold: number
  /** Remaining of every unmet goal the recipient has in the period. */
  unmet: UnmetGoal[]
}): GoalAlertText {
  const { subject, threshold, unmet } = input
  const noun = goalNoun(subject)
  const who = subject.teamName
    ? `A equipe ${subject.teamName} atingiu`
    : 'Você atingiu'
  const rest = remainingSentence(unmet)
  return {
    title: `${who} ${threshold}% da ${noun}!`,
    body: rest,
  }
}

export function reachedAlertText(input: {
  subject: GoalAlertSubject
  unmet: UnmetGoal[]
}): GoalAlertText {
  const { subject, unmet } = input
  const noun = goalNoun(subject)
  const who = subject.teamName
    ? `A equipe ${subject.teamName} concluiu`
    : 'Você concluiu'
  const rest = remainingSentence(unmet)
  return {
    title: `Meta concluída! ${who} a ${noun}.`,
    body: rest ? `Ainda em aberto: ${rest.replace(' para concluir', '')}.` : '',
  }
}

export function atRiskAlertText(input: {
  subject: GoalAlertSubject
  pct: number
  msRemaining: number
  unmet: UnmetGoal[]
}): GoalAlertText {
  const { subject, pct, msRemaining, unmet } = input
  const noun = goalNoun(subject)
  const owner = subject.teamName
    ? `A ${noun} da equipe ${subject.teamName}`
    : `Sua ${noun}`
  const rest = remainingSentence(unmet)
  const time = formatTimeRemaining(msRemaining)
  return {
    title: `Atenção: ${owner} está em risco`,
    body: `Só ${pct}% concluído e ${msRemaining > 0 ? `restam ${time}` : 'o prazo acabou'}.${rest ? ` ${rest}.` : ''}`,
  }
}

export interface ThresholdDecision {
  /** The one threshold to announce now, if any. */
  send: number | null
  /** Every crossed threshold to record (announced or skipped). */
  record: number[]
}

/**
 * Which threshold to announce. When progress jumps over several at once
 * only the highest is sent; the lower ones are recorded as done so they
 * never fire later. 100 is always part of the set.
 */
export function decideThreshold(input: {
  pct: number
  thresholds: readonly number[]
  alreadySent: ReadonlySet<number>
}): ThresholdDecision {
  const all = Array.from(new Set([...input.thresholds, 100]))
    .filter((value) => value > 0 && value <= 100)
    .sort((a, b) => a - b)
  const crossed = all.filter((value) => value <= input.pct)
  const fresh = crossed.filter((value) => !input.alreadySent.has(value))
  if (fresh.length === 0) return { send: null, record: [] }
  return { send: fresh[fresh.length - 1], record: fresh }
}

export function isAtRisk(input: {
  pct: number
  elapsedPct: number
  started: boolean
  ended: boolean
}): boolean {
  if (!input.started || input.ended) return false
  return (
    100 - input.elapsedPct < AT_RISK_TIME_LEFT_PCT &&
    input.pct < AT_RISK_MAX_PCT
  )
}
