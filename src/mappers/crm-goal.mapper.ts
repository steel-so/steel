import type { CrmGoalPeriodResult } from '@prisma/client'
import type { GoalSubject } from '@/src/lib/crm-goals/evaluate'
import type { GoalMetricKey } from '@/src/lib/crm-goals/metrics'
import {
  computeProgress,
  formatTimeRemaining,
} from '@/src/lib/crm-goals/progress'
import type { CrmGoalWithRelations } from '@/src/repositories/crm-goal.repository'
import type {
  CrmGoalContributorDTO,
  CrmGoalDTO,
  CrmGoalPeriodResultDTO,
  CrmGoalProgressDTO,
} from '@/types/crm-goal'

export function toGoalDTO(
  goal: CrmGoalWithRelations,
  canManage: boolean,
): CrmGoalDTO {
  return {
    id: goal.id,
    workspaceId: goal.workspaceId,
    name: goal.name,
    metric: goal.metric,
    scope: goal.scope,
    ownerUserId: goal.ownerUserId,
    ownerName: goal.owner ? goal.owner.name || goal.owner.email : null,
    teamId: goal.teamId,
    teamName: goal.team?.name ?? null,
    periodicity: goal.periodicity,
    target: Number(goal.target),
    customStartsAt: goal.customStartsAt?.toISOString() ?? null,
    customEndsAt: goal.customEndsAt?.toISOString() ?? null,
    active: goal.active,
    legacyQuotaId: goal.legacyQuotaId,
    createdById: goal.createdById,
    createdAt: goal.createdAt.toISOString(),
    updatedAt: goal.updatedAt.toISOString(),
    canManage,
  }
}

/** The users whose work counts toward the goal. */
export function goalUserIds(goal: CrmGoalWithRelations): string[] {
  if (goal.scope === 'TEAM') {
    return goal.team?.members.map((member) => member.userId) ?? []
  }
  return goal.ownerUserId ? [goal.ownerUserId] : []
}

export function toGoalSubject(goal: CrmGoalWithRelations): GoalSubject {
  return {
    id: goal.id,
    workspaceId: goal.workspaceId,
    metric: goal.metric as GoalMetricKey,
    periodicity: goal.periodicity,
    customStartsAt: goal.customStartsAt,
    customEndsAt: goal.customEndsAt,
    userIds: goalUserIds(goal),
  }
}

export function toProgressDTO(input: {
  goal: CrmGoalWithRelations
  canManage: boolean
  period: { start: Date; end: Date }
  achieved: number
  byUser: Map<string, number>
  names: Map<string, string>
  now: Date
}): CrmGoalProgressDTO {
  const { goal, period, achieved, byUser, names, now } = input
  const progress = computeProgress({
    target: Number(goal.target),
    achieved,
    period,
    now,
  })
  const contributors: CrmGoalContributorDTO[] =
    goal.scope === 'TEAM'
      ? goalUserIds(goal)
          .map((userId) => ({
            userId,
            name: names.get(userId) ?? 'Membro',
            achieved: byUser.get(userId) ?? 0,
          }))
          .sort((a, b) => b.achieved - a.achieved)
      : []

  return {
    ...toGoalDTO(goal, input.canManage),
    periodStart: period.start.toISOString(),
    periodEnd: period.end.toISOString(),
    achieved: progress.achieved,
    pct: progress.pct,
    remaining: progress.remaining,
    elapsedPct: progress.elapsedPct,
    msRemaining: progress.msRemaining,
    daysRemaining: progress.daysRemaining,
    hoursRemaining: progress.hoursRemaining,
    timeRemainingLabel: formatTimeRemaining(progress.msRemaining),
    pace: progress.pace,
    contributors,
  }
}

export function toResultDTO(
  result: CrmGoalPeriodResult,
): CrmGoalPeriodResultDTO {
  return {
    id: result.id,
    goalId: result.goalId,
    metric: result.metric as GoalMetricKey,
    periodStart: result.periodStart.toISOString(),
    periodEnd: result.periodEnd.toISOString(),
    target: Number(result.target),
    achieved: Number(result.achieved),
    pct: result.pct,
    reached: result.pct >= 100,
    closedAt: result.closedAt.toISOString(),
  }
}
