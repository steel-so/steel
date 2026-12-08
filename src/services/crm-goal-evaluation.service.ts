import { logger } from '@/lib/axiom/logger'
import {
  atRiskAlertText,
  AT_RISK_THRESHOLD,
  decideThreshold,
  isAtRisk,
  progressAlertText,
  reachedAlertText,
  type GoalAlertSubject,
  type GoalAlertText,
  type UnmetGoal,
} from '@/src/lib/crm-goals/alerts'
import { type GoalSubject, measureGoals } from '@/src/lib/crm-goals/evaluate'
import { closedPeriods, type GoalPeriod } from '@/src/lib/crm-goals/period'
import {
  computeProgress,
  percentOf,
} from '@/src/lib/crm-goals/progress'
import type { GoalDb } from '@/src/lib/crm-goals/metrics'
import { emitWorkflowTrigger } from '@/src/lib/crm-workflow/emit'
import { prisma } from '@/src/lib/prisma'
import { ok, type Result } from '@/src/lib/result'
import { goalUserIds, toGoalSubject } from '@/src/mappers/crm-goal.mapper'
import {
  alertKey,
  CrmGoalRepository,
  type CrmGoalWithRelations,
} from '@/src/repositories/crm-goal.repository'
import { CrmSettingsService } from './crm-settings.service'
import { notifyCrmGoalAlert } from './crm-notifications'
import { workspaceAdminIds } from './notification-emitter'

/** How far back the close job looks for periods that were never snapshotted. */
const CLOSE_LOOKBACK_PERIODS = 12

export interface CloseResult {
  goals: number
  closed: number
}

export interface EvaluateResult {
  goals: number
  alerts: number
  notified: number
}

const db = () => prisma as unknown as GoalDb

function alertSubject(goal: CrmGoalWithRelations): GoalAlertSubject {
  return {
    periodicity: goal.periodicity,
    custom: !!goal.customStartsAt,
    teamName: goal.scope === 'TEAM' ? (goal.team?.name ?? null) : null,
  }
}

export const CrmGoalEvaluationService = {
  /**
   * Snapshots every period that ended and has no result yet (idempotent:
   * `(goalId, periodStart)` is unique and duplicates are skipped).
   */
  async closePeriods(now: Date = new Date()): Promise<Result<CloseResult>> {
    const goals = await CrmGoalRepository.listAllForClosing()
    if (!goals.ok) return goals
    const active = goals.value.filter((goal) => goal.active)
    if (active.length === 0) return ok({ goals: 0, closed: 0 })

    const latest = await CrmGoalRepository.latestResultStarts(
      active.map((goal) => goal.id),
    )
    if (!latest.ok) return latest

    const pending: { goal: CrmGoalWithRelations; period: GoalPeriod }[] = []
    for (const goal of active) {
      const last = latest.value.get(goal.id)
      const periods = closedPeriods(
        goal,
        now,
        goal.createdAt,
        CLOSE_LOOKBACK_PERIODS,
      ).filter((period) => !last || period.start > last)
      for (const period of periods) pending.push({ goal, period })
    }
    if (pending.length === 0) return ok({ goals: active.length, closed: 0 })

    const subjects = new Map<string, GoalPeriod>()
    const subjectList: GoalSubject[] = pending.map(({ goal, period }) => {
      const id = `${goal.id}@${period.start.getTime()}`
      subjects.set(id, period)
      return { ...toGoalSubject(goal), id }
    })
    const measures = await measureGoals(
      db(),
      subjectList,
      now,
      (subject) => subjects.get(subject.id) as GoalPeriod,
    )

    const rows = pending.map(({ goal, period }) => {
      const measure = measures.get(`${goal.id}@${period.start.getTime()}`)
      const achieved = measure?.achieved ?? 0
      const target = Number(goal.target)
      return {
        workspaceId: goal.workspaceId,
        goalId: goal.id,
        metric: goal.metric,
        periodStart: period.start,
        periodEnd: period.end,
        target,
        achieved,
        pct: percentOf(achieved, target),
      }
    })
    const created = await CrmGoalRepository.createResults(rows)
    if (!created.ok) return created
    return ok({ goals: active.length, closed: created.value })
  },

  /**
   * Announces progress thresholds, completion and risk for goals in their
   * current period. Idempotent: each `(goal, period, threshold)` is claimed
   * in `crm_goal_alerts` before anything is sent.
   */
  async evaluateAlerts(
    now: Date = new Date(),
  ): Promise<Result<EvaluateResult>> {
    const goals = await CrmGoalRepository.listActiveForEvaluation()
    if (!goals.ok) return goals
    if (goals.value.length === 0) {
      return ok({ goals: 0, alerts: 0, notified: 0 })
    }

    const byWorkspace = new Map<string, CrmGoalWithRelations[]>()
    for (const goal of goals.value) {
      const list = byWorkspace.get(goal.workspaceId) ?? []
      list.push(goal)
      byWorkspace.set(goal.workspaceId, list)
    }

    const totals: EvaluateResult = { goals: 0, alerts: 0, notified: 0 }
    for (const [workspaceId, workspaceGoals] of byWorkspace) {
      const settings = await CrmSettingsService.resolve(workspaceId)
      if (!settings.ok) {
        logger.warn('crm_goals.evaluate.settings_failed', {
          component: 'CrmGoalEvaluation',
          workspaceId,
          code: settings.error.code,
        })
        continue
      }
      if (!settings.value.goalNotificationsEnabled) continue

      const result = await evaluateWorkspace({
        workspaceId,
        goals: workspaceGoals,
        thresholds: settings.value.goalAlertThresholds,
        notifyManagers: settings.value.goalNotifyManagers,
        now,
      })
      if (!result.ok) return result
      totals.goals += workspaceGoals.length
      totals.alerts += result.value.alerts
      totals.notified += result.value.notified
    }
    return ok(totals)
  },
}

interface Evaluated {
  goal: CrmGoalWithRelations
  period: GoalPeriod
  pct: number
  remaining: number
  elapsedPct: number
  msRemaining: number
  started: boolean
  ended: boolean
  recipients: string[]
}

async function evaluateWorkspace(input: {
  workspaceId: string
  goals: CrmGoalWithRelations[]
  thresholds: number[]
  notifyManagers: boolean
  now: Date
}): Promise<Result<{ alerts: number; notified: number }>> {
  const { workspaceId, now } = input
  const measures = await measureGoals(
    db(),
    input.goals.map(toGoalSubject),
    now,
  )

  const live: Evaluated[] = []
  for (const goal of input.goals) {
    const measure = measures.get(goal.id)
    if (!measure) continue
    const target = Number(goal.target)
    const progress = computeProgress({
      target,
      achieved: measure.achieved,
      period: measure.period,
      now,
    })
    const started = now >= measure.period.start
    const ended = now >= measure.period.end
    if (!started || ended) continue
    live.push({
      goal,
      period: measure.period,
      pct: progress.pct,
      remaining: progress.remaining,
      elapsedPct: progress.elapsedPct,
      msRemaining: progress.msRemaining,
      started,
      ended,
      recipients: goalUserIds(goal),
    })
  }
  if (live.length === 0) return ok({ alerts: 0, notified: 0 })

  const sent = await CrmGoalRepository.listSentThresholds(
    live.map((item) => ({
      goalId: item.goal.id,
      periodStart: item.period.start,
    })),
  )
  if (!sent.ok) return sent

  const unmetOf = (userId: string): UnmetGoal[] =>
    live
      .filter((item) => item.pct < 100 && item.recipients.includes(userId))
      .map((item) => ({ metric: item.goal.metric, remaining: item.remaining }))

  const managerIds = input.notifyManagers
    ? await workspaceAdminIds(workspaceId)
    : []

  let alerts = 0
  let notified = 0

  for (const item of live) {
    const { goal, period } = item
    const already =
      sent.value.get(alertKey(goal.id, period.start)) ?? new Set<number>()
    const base = { workspaceId, goalId: goal.id, periodStart: period.start }

    const decision = decideThreshold({
      pct: item.pct,
      thresholds: input.thresholds,
      alreadySent: already,
    })
    if (decision.send !== null) {
      const skipped = decision.record.filter((value) => value !== decision.send)
      const recorded = await CrmGoalRepository.recordAlerts(
        skipped.map((threshold) => ({ ...base, threshold })),
      )
      if (!recorded.ok) return recorded
      const claimed = await CrmGoalRepository.claimAlert({
        ...base,
        threshold: decision.send,
      })
      if (!claimed.ok) return claimed
      if (claimed.value) {
        alerts += 1
        if (decision.send >= 100) {
          void emitWorkflowTrigger('goal-reached', {
            workspaceId,
            refId: `${goal.id}:${period.start.toISOString()}`,
            entityId: goal.id,
            source: 'system',
            data: {
              goalId: goal.id,
              metric: goal.metric,
              scope: goal.scope,
              target: Number(goal.target),
              pct: item.pct,
              ownerUserId: goal.ownerUserId,
              teamId: goal.teamId,
              periodStart: period.start.toISOString(),
              periodEnd: period.end.toISOString(),
            },
          })
        }
        notified += await deliver({
          item,
          managerIds,
          kind: decision.send >= 100 ? 'CRM_GOAL_REACHED' : 'CRM_GOAL_PROGRESS',
          threshold: decision.send,
          textFor: (userId) =>
            decision.send >= 100
              ? reachedAlertText({
                  subject: alertSubject(goal),
                  unmet: unmetOf(userId),
                })
              : progressAlertText({
                  subject: alertSubject(goal),
                  threshold: decision.send as number,
                  unmet: unmetOf(userId),
                }),
        })
      }
    }

    if (
      !already.has(AT_RISK_THRESHOLD) &&
      isAtRisk({
        pct: item.pct,
        elapsedPct: item.elapsedPct,
        started: item.started,
        ended: item.ended,
      })
    ) {
      const claimed = await CrmGoalRepository.claimAlert({
        ...base,
        threshold: AT_RISK_THRESHOLD,
      })
      if (!claimed.ok) return claimed
      if (claimed.value) {
        alerts += 1
        notified += await deliver({
          item,
          managerIds,
          kind: 'CRM_GOAL_AT_RISK',
          threshold: AT_RISK_THRESHOLD,
          textFor: (userId) =>
            atRiskAlertText({
              subject: alertSubject(goal),
              pct: item.pct,
              msRemaining: item.msRemaining,
              unmet: unmetOf(userId),
            }),
        })
      }
    }
  }

  return ok({ alerts, notified })
}

async function deliver(input: {
  item: Evaluated
  managerIds: string[]
  kind: 'CRM_GOAL_PROGRESS' | 'CRM_GOAL_REACHED' | 'CRM_GOAL_AT_RISK'
  threshold: number
  textFor: (userId: string) => GoalAlertText
}): Promise<number> {
  const { item } = input
  let count = 0
  for (const userId of item.recipients) {
    const text = input.textFor(userId)
    count += await notifyCrmGoalAlert({
      workspaceId: item.goal.workspaceId,
      recipients: [userId],
      kind: input.kind,
      title: text.title,
      body: text.body,
      goalId: item.goal.id,
      periodStart: item.period.start,
      threshold: input.threshold,
    })
  }

  const managers = input.managerIds.filter(
    (id) => !item.recipients.includes(id),
  )
  if (managers.length > 0) {
    const who =
      item.goal.scope === 'TEAM'
        ? `Equipe ${item.goal.team?.name ?? ''}`.trim()
        : (item.goal.owner?.name ?? 'Vendedor')
    const text = input.textFor(item.recipients[0] ?? '')
    count += await notifyCrmGoalAlert({
      workspaceId: item.goal.workspaceId,
      recipients: managers,
      kind: input.kind,
      title: `${who}: ${text.title}`,
      body: text.body,
      goalId: item.goal.id,
      periodStart: item.period.start,
      threshold: input.threshold,
    })
  }
  return count
}
