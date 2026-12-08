import type { CrmQuota } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { forbidden, notFound, validationError } from '@/src/errors'
import { measureGoals } from '@/src/lib/crm-goals/evaluate'
import { streakOf, userPeriods } from '@/src/lib/crm-goals/history'
import { GOAL_METRICS, type GoalDb } from '@/src/lib/crm-goals/metrics'
import { GOAL_TIME_ZONE, periodContaining } from '@/src/lib/crm-goals/period'
import { quotaGoalWindow } from '@/src/lib/crm-goals/quota'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import {
  toGoalSubject,
  toProgressDTO,
  toResultDTO,
} from '@/src/mappers/crm-goal.mapper'
import {
  CrmGoalRepository,
  type CrmGoalWithRelations,
} from '@/src/repositories/crm-goal.repository'
import { CrmQuotaRepository } from '@/src/repositories/crm-quota.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import type {
  CreateCrmGoalDTO,
  CrmGoalHistoryQueryDTO,
  CrmGoalRankingQueryDTO,
  ListCrmGoalsDTO,
  UpdateCrmGoalDTO,
} from '@/src/schemas/crm-goal.schema'
import type {
  CrmGoalHistoryDTO,
  CrmGoalProgressDTO,
  CrmGoalRankingDTO,
  CrmGoalTeamOptionDTO,
} from '@/types/crm-goal'
import { assertModuleMember } from './authz'

interface Access {
  actorId: string
  isPrivileged: boolean
  /** Teams the actor belongs to. */
  teamIds: Set<string>
}

function canSee(
  goal: { ownerUserId: string | null; teamId: string | null },
  access: Access,
) {
  if (access.isPrivileged) return true
  if (goal.ownerUserId === access.actorId) return true
  return !!goal.teamId && access.teamIds.has(goal.teamId)
}

function canManage(goal: CrmGoalWithRelations, access: Access) {
  if (access.isPrivileged) return true
  return goal.scope === 'USER' && goal.ownerUserId === access.actorId
}

async function resolveAccess(
  actorId: string,
  workspaceId: string,
): Promise<Result<Access & { teams: CrmGoalTeamOptionDTO[] }>> {
  const membership = await assertModuleMember(actorId, workspaceId, 'CRM')
  if (!membership.ok) return membership
  const teams = await CrmGoalRepository.listTeams(workspaceId)
  if (!teams.ok) return teams
  return ok({
    actorId,
    isPrivileged: membership.value.isPrivileged,
    teamIds: new Set(
      teams.value
        .filter((team) => team.memberIds.includes(actorId))
        .map((team) => team.id),
    ),
    teams: teams.value,
  })
}

async function memberNames(workspaceId: string) {
  const members =
    await MembershipRepository.listWithUserByWorkspace(workspaceId)
  if (!members.ok) return members
  return ok(
    new Map(
      members.value.map((member) => [
        member.user.id,
        member.user.name || member.user.email,
      ]),
    ),
  )
}

function parseDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined
  return value === null ? null : new Date(value)
}

export const CrmGoalService = {
  /** Goals the caller may see, each measured in its current period. */
  async list(
    actorId: string,
    workspaceId: string,
    filters: ListCrmGoalsDTO,
    now: Date = new Date(),
  ): Promise<Result<CrmGoalProgressDTO[]>> {
    const access = await resolveAccess(actorId, workspaceId)
    if (!access.ok) return access

    const [goals, names] = await Promise.all([
      CrmGoalRepository.listByWorkspace(workspaceId, {
        includeInactive: filters.includeInactive === 'true',
      }),
      memberNames(workspaceId),
    ])
    if (!goals.ok) return goals
    if (!names.ok) return names

    const visible = goals.value.filter((goal) => {
      if (!canSee(goal, access.value)) return false
      if (filters.view === 'mine') return goal.ownerUserId === actorId
      if (filters.view === 'team') return goal.scope === 'TEAM'
      return true
    })

    const measures = await measureGoals(
      prisma as unknown as GoalDb,
      visible.map(toGoalSubject),
      now,
    )

    return ok(
      visible.flatMap((goal) => {
        const measure = measures.get(goal.id)
        if (!measure) return []
        return [
          toProgressDTO({
            goal,
            canManage: canManage(goal, access.value),
            period: measure.period,
            achieved: measure.achieved,
            byUser: measure.byUser,
            names: names.value,
            now,
          }),
        ]
      }),
    )
  },

  async get(
    actorId: string,
    workspaceId: string,
    goalId: string,
    now: Date = new Date(),
  ): Promise<Result<CrmGoalProgressDTO>> {
    const access = await resolveAccess(actorId, workspaceId)
    if (!access.ok) return access
    const goal = await CrmGoalRepository.findById(goalId, workspaceId)
    if (!goal.ok) return goal
    if (!canSee(goal.value, access.value)) return err(notFound('CrmGoal'))
    return CrmGoalService.progressOf(
      goal.value,
      canManage(goal.value, access.value),
      workspaceId,
      now,
    )
  },

  async progressOf(
    goal: CrmGoalWithRelations,
    manage: boolean,
    workspaceId: string,
    now: Date,
  ): Promise<Result<CrmGoalProgressDTO>> {
    const names = await memberNames(workspaceId)
    if (!names.ok) return names
    const measures = await measureGoals(
      prisma as unknown as GoalDb,
      [toGoalSubject(goal)],
      now,
    )
    const measure = measures.get(goal.id)
    if (!measure) return err(notFound('CrmGoal'))
    return ok(
      toProgressDTO({
        goal,
        canManage: manage,
        period: measure.period,
        achieved: measure.achieved,
        byUser: measure.byUser,
        names: names.value,
        now,
      }),
    )
  },

  /** Teams the goal dialog can pick from. */
  async listTeams(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<CrmGoalTeamOptionDTO[]>> {
    const access = await resolveAccess(actorId, workspaceId)
    if (!access.ok) return access
    return ok(
      access.value.teams.filter(
        (team) =>
          access.value.isPrivileged || access.value.teamIds.has(team.id),
      ),
    )
  },

  async create(
    actorId: string,
    workspaceId: string,
    dto: CreateCrmGoalDTO,
  ): Promise<Result<CrmGoalProgressDTO>> {
    const access = await resolveAccess(actorId, workspaceId)
    if (!access.ok) return access

    const ownerUserId =
      dto.scope === 'USER' ? (dto.ownerUserId ?? actorId) : undefined
    const forOthers = dto.scope === 'TEAM' || ownerUserId !== actorId
    if (forOthers && !access.value.isPrivileged) {
      return err(forbidden())
    }

    if (ownerUserId) {
      const member = await MembershipRepository.findByUserAndWorkspace(
        ownerUserId,
        workspaceId,
      )
      if (!member.ok) return member
      if (!member.value) {
        return err(validationError('O responsável não é membro do workspace'))
      }
    }
    if (dto.scope === 'TEAM') {
      const exists = access.value.teams.some((team) => team.id === dto.teamId)
      if (!exists) return err(validationError('Equipe não encontrada'))
    }

    const created = await CrmGoalRepository.create({
      workspaceId,
      name: dto.name || null,
      metric: dto.metric,
      scope: dto.scope,
      ownerUserId: ownerUserId ?? null,
      teamId: dto.scope === 'TEAM' ? (dto.teamId ?? null) : null,
      periodicity: dto.periodicity,
      target: dto.target,
      customStartsAt: dto.customStartsAt ? new Date(dto.customStartsAt) : null,
      customEndsAt: dto.customEndsAt ? new Date(dto.customEndsAt) : null,
      createdById: actorId,
    })
    if (!created.ok) {
      auditMutation({
        entity: 'crm_goal',
        action: 'create',
        actorId,
        outcome: 'failure',
        reason: created.error.code,
      })
      return created
    }

    auditMutation({
      entity: 'crm_goal',
      action: 'create',
      actorId,
      targetId: created.value.id,
      meta: {
        metric: dto.metric,
        scope: dto.scope,
        periodicity: dto.periodicity,
      },
    })
    return CrmGoalService.progressOf(
      created.value,
      true,
      workspaceId,
      new Date(),
    )
  },

  async update(
    actorId: string,
    workspaceId: string,
    goalId: string,
    dto: UpdateCrmGoalDTO,
  ): Promise<Result<CrmGoalProgressDTO>> {
    const access = await resolveAccess(actorId, workspaceId)
    if (!access.ok) return access
    const existing = await CrmGoalRepository.findById(goalId, workspaceId)
    if (!existing.ok) return existing
    if (!canSee(existing.value, access.value)) return err(notFound('CrmGoal'))
    if (!canManage(existing.value, access.value)) return err(forbidden())

    const customStartsAt = parseDate(dto.customStartsAt)
    const customEndsAt = parseDate(dto.customEndsAt)
    const start =
      customStartsAt === undefined
        ? existing.value.customStartsAt
        : customStartsAt
    const end =
      customEndsAt === undefined ? existing.value.customEndsAt : customEndsAt
    if (!!start !== !!end) {
      return err(validationError('Informe o início e o fim do intervalo'))
    }
    if (start && end && end <= start) {
      return err(validationError('O fim deve ser depois do início'))
    }

    const updated = await CrmGoalRepository.update(goalId, {
      name: dto.name,
      target: dto.target,
      periodicity: dto.periodicity,
      active: dto.active,
      customStartsAt,
      customEndsAt,
      updatedById: actorId,
    })
    if (!updated.ok) return updated

    if (existing.value.legacyQuotaId && dto.target !== undefined) {
      await CrmQuotaRepository.update(existing.value.legacyQuotaId, {
        targetAmount: dto.target,
        updatedById: actorId,
      })
    }

    auditMutation({
      entity: 'crm_goal',
      action: 'update',
      actorId,
      targetId: goalId,
      meta: { fields: Object.keys(dto) },
    })
    return CrmGoalService.progressOf(
      updated.value,
      true,
      workspaceId,
      new Date(),
    )
  },

  async remove(
    actorId: string,
    workspaceId: string,
    goalId: string,
  ): Promise<Result<void>> {
    const access = await resolveAccess(actorId, workspaceId)
    if (!access.ok) return access
    const existing = await CrmGoalRepository.findById(goalId, workspaceId)
    if (!existing.ok) return existing
    if (!canSee(existing.value, access.value)) return err(notFound('CrmGoal'))
    if (!canManage(existing.value, access.value)) return err(forbidden())

    const removed = await CrmGoalRepository.softDelete(goalId)
    if (!removed.ok) return removed
    if (existing.value.legacyQuotaId) {
      await CrmQuotaRepository.delete(existing.value.legacyQuotaId)
    }

    auditMutation({
      entity: 'crm_goal',
      action: 'delete',
      actorId,
      targetId: goalId,
    })
    return ok(undefined)
  },

  /** Closed periods the caller may see, with streaks per goal and per user. */
  async history(
    actorId: string,
    workspaceId: string,
    filters: CrmGoalHistoryQueryDTO,
  ): Promise<Result<CrmGoalHistoryDTO>> {
    const access = await resolveAccess(actorId, workspaceId)
    if (!access.ok) return access

    const [rows, names] = await Promise.all([
      CrmGoalRepository.listResults({
        workspaceId,
        goalId: filters.goalId,
        userIds: filters.userId ? [filters.userId] : undefined,
        limit: filters.limit,
      }),
      memberNames(workspaceId),
    ])
    if (!rows.ok) return rows
    if (!names.ok) return names

    const visible = rows.value.filter((row) => canSee(row.goal, access.value))

    const byUser = new Map<string, { periodStart: Date; pct: number }[]>()
    for (const row of visible) {
      const owner = row.goal.ownerUserId
      if (!owner) continue
      const list = byUser.get(owner) ?? []
      list.push({ periodStart: row.periodStart, pct: row.pct })
      byUser.set(owner, list)
    }

    const perUser = Array.from(byUser, ([userId, points]) => ({
      userId,
      name: names.value.get(userId) ?? 'Membro',
      ...streakOf(userPeriods(points)),
    })).sort((a, b) => b.best - a.best || b.reached - a.reached)

    return ok({
      results: visible.map(toResultDTO),
      streak: streakOf(visible),
      perUser,
    })
  },

  /** Everyone's result on one metric in the current period, best first. */
  async ranking(
    actorId: string,
    workspaceId: string,
    query: CrmGoalRankingQueryDTO,
    now: Date = new Date(),
  ): Promise<Result<CrmGoalRankingDTO>> {
    const access = await resolveAccess(actorId, workspaceId)
    if (!access.ok) return access

    const [names, goals] = await Promise.all([
      memberNames(workspaceId),
      CrmGoalRepository.listByWorkspace(workspaceId),
    ])
    if (!names.ok) return names
    if (!goals.ok) return goals

    const period = periodContaining(query.periodicity, now, GOAL_TIME_ZONE)
    const userIds = Array.from(names.value.keys())
    const values = await GOAL_METRICS[query.metric].query(
      prisma as unknown as GoalDb,
      {
        workspaceId,
        userIds,
        from: period.start,
        to: period.end,
        now,
      },
    )

    const targets = new Map<string, number>()
    for (const goal of goals.value) {
      if (
        goal.scope === 'USER' &&
        goal.ownerUserId &&
        goal.metric === query.metric &&
        goal.periodicity === query.periodicity &&
        !goal.customStartsAt
      ) {
        targets.set(goal.ownerUserId, Number(goal.target))
      }
    }

    const rows = userIds
      .map((userId) => {
        const achieved = values.get(userId) ?? 0
        const target = targets.get(userId) ?? null
        return {
          userId,
          name: names.value.get(userId) ?? 'Membro',
          achieved,
          target,
          pct: target ? Math.round((achieved / target) * 100) : null,
        }
      })
      .filter((row) => row.achieved > 0 || row.target !== null)
      .sort((a, b) => b.achieved - a.achieved || a.name.localeCompare(b.name))

    return ok({
      metric: query.metric,
      periodicity: query.periodicity,
      periodStart: period.start.toISOString(),
      periodEnd: period.end.toISOString(),
      rows,
    })
  },

  /** Quota → goal: keeps the migrated goal in step with `CrmQuotaService`. */
  async syncFromQuota(
    actorId: string,
    quota: Pick<
      CrmQuota,
      'id' | 'workspaceId' | 'ownerId' | 'period' | 'periodKey' | 'targetAmount'
    >,
  ): Promise<Result<void>> {
    const window = quotaGoalWindow(quota.period, quota.periodKey)
    const target = Number(quota.targetAmount)
    if (!window || target <= 0) {
      return CrmGoalRepository.deleteByQuota(quota.id)
    }
    return CrmGoalRepository.upsertFromQuota({
      workspaceId: quota.workspaceId,
      ownerUserId: quota.ownerId,
      periodicity: window.periodicity,
      target,
      customStartsAt: window.start,
      customEndsAt: window.end,
      legacyQuotaId: quota.id,
      actorId,
    })
  },

  removeForQuota(quotaId: string): Promise<Result<void>> {
    return CrmGoalRepository.deleteByQuota(quotaId)
  },
}
