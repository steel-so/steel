import type {
  CrmGoal,
  CrmGoalMetric,
  CrmGoalPeriodicity,
  CrmGoalPeriodResult,
  CrmGoalScope,
  Prisma,
} from '@prisma/client'
import { crmGoalNotFound } from '@/src/errors'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

const goalInclude = {
  owner: { select: { id: true, name: true, email: true } },
  team: {
    select: {
      id: true,
      name: true,
      members: { select: { userId: true } },
    },
  },
} satisfies Prisma.CrmGoalInclude

export type CrmGoalWithRelations = Prisma.CrmGoalGetPayload<{
  include: typeof goalInclude
}>

export interface CreateGoalData {
  workspaceId: string
  name?: string | null
  metric: CrmGoalMetric
  scope: CrmGoalScope
  ownerUserId?: string | null
  teamId?: string | null
  periodicity: CrmGoalPeriodicity
  target: number
  customStartsAt?: Date | null
  customEndsAt?: Date | null
  legacyQuotaId?: string | null
  createdById: string
}

export interface UpdateGoalData {
  name?: string | null
  target?: number
  periodicity?: CrmGoalPeriodicity
  active?: boolean
  customStartsAt?: Date | null
  customEndsAt?: Date | null
  updatedById?: string
}

export interface ResultData {
  workspaceId: string
  goalId: string
  metric: CrmGoalMetric
  periodStart: Date
  periodEnd: Date
  target: number
  achieved: number
  pct: number
}

export const CrmGoalRepository = {
  async listByWorkspace(
    workspaceId: string,
    options: { includeInactive?: boolean } = {},
  ): Promise<Result<CrmGoalWithRelations[]>> {
    try {
      const goals = await prisma.crmGoal.findMany({
        where: {
          workspaceId,
          deletedAt: null,
          ...(options.includeInactive ? {} : { active: true }),
        },
        include: goalInclude,
        orderBy: [{ createdAt: 'desc' }],
      })
      return ok(goals)
    } catch (error) {
      return err(dbError('Failed to list CRM goals', error))
    }
  },

  async findById(
    id: string,
    workspaceId: string,
  ): Promise<Result<CrmGoalWithRelations>> {
    try {
      const goal = await prisma.crmGoal.findFirst({
        where: { id, workspaceId, deletedAt: null },
        include: goalInclude,
      })
      if (!goal) return err(crmGoalNotFound())
      return ok(goal)
    } catch (error) {
      return err(dbError('Failed to find CRM goal', error))
    }
  },

  async findByLegacyQuotaId(
    legacyQuotaId: string,
  ): Promise<Result<CrmGoal | null>> {
    try {
      return ok(await prisma.crmGoal.findUnique({ where: { legacyQuotaId } }))
    } catch (error) {
      return err(dbError('Failed to find CRM goal by quota', error))
    }
  },

  async create(data: CreateGoalData): Promise<Result<CrmGoalWithRelations>> {
    try {
      const goal = await prisma.crmGoal.create({
        data,
        include: goalInclude,
      })
      return ok(goal)
    } catch (error) {
      return err(dbError('Failed to create CRM goal', error))
    }
  },

  async update(
    id: string,
    data: UpdateGoalData,
  ): Promise<Result<CrmGoalWithRelations>> {
    try {
      const goal = await prisma.crmGoal.update({
        where: { id },
        data,
        include: goalInclude,
      })
      return ok(goal)
    } catch (error) {
      return err(dbError('Failed to update CRM goal', error))
    }
  },

  /** Mirrors a quota into its goal (created on first sight). */
  async upsertFromQuota(data: {
    workspaceId: string
    ownerUserId: string
    periodicity: CrmGoalPeriodicity
    target: number
    customStartsAt: Date
    customEndsAt: Date
    legacyQuotaId: string
    actorId: string
  }): Promise<Result<void>> {
    try {
      await prisma.crmGoal.upsert({
        where: { legacyQuotaId: data.legacyQuotaId },
        create: {
          workspaceId: data.workspaceId,
          metric: 'SALES_VALUE',
          scope: 'USER',
          ownerUserId: data.ownerUserId,
          periodicity: data.periodicity,
          target: data.target,
          customStartsAt: data.customStartsAt,
          customEndsAt: data.customEndsAt,
          legacyQuotaId: data.legacyQuotaId,
          createdById: data.actorId,
        },
        update: {
          target: data.target,
          deletedAt: null,
          active: true,
          updatedById: data.actorId,
        },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to mirror quota into goal', error))
    }
  },

  async deleteByQuota(legacyQuotaId: string): Promise<Result<void>> {
    try {
      await prisma.crmGoal.deleteMany({ where: { legacyQuotaId } })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to delete quota goal', error))
    }
  },

  async softDelete(id: string): Promise<Result<void>> {
    try {
      await prisma.crmGoal.update({
        where: { id },
        data: { deletedAt: new Date(), active: false },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to delete CRM goal', error))
    }
  },

  /** Teams of the workspace with their members (the WhatsApp team model). */
  async listTeams(
    workspaceId: string,
  ): Promise<Result<{ id: string; name: string; memberIds: string[] }[]>> {
    try {
      const teams = await prisma.whatsAppTeam.findMany({
        where: { workspaceId },
        select: {
          id: true,
          name: true,
          members: { select: { userId: true } },
        },
        orderBy: { name: 'asc' },
      })
      return ok(
        teams.map((team) => ({
          id: team.id,
          name: team.name,
          memberIds: team.members.map((member) => member.userId),
        })),
      )
    } catch (error) {
      return err(dbError('Failed to list teams for goals', error))
    }
  },

  /** Active goals of every workspace — the worker's evaluation batch. */
  async listActiveForEvaluation(): Promise<Result<CrmGoalWithRelations[]>> {
    try {
      const goals = await prisma.crmGoal.findMany({
        where: { active: true, deletedAt: null },
        include: goalInclude,
      })
      return ok(goals)
    } catch (error) {
      return err(dbError('Failed to list goals for evaluation', error))
    }
  },

  /** Every non-deleted goal, for the period-close job. */
  async listAllForClosing(): Promise<Result<CrmGoalWithRelations[]>> {
    try {
      const goals = await prisma.crmGoal.findMany({
        where: { deletedAt: null },
        include: goalInclude,
      })
      return ok(goals)
    } catch (error) {
      return err(dbError('Failed to list goals for closing', error))
    }
  },

  async listResults(filter: {
    workspaceId: string
    goalId?: string
    userIds?: string[]
    limit: number
  }): Promise<
    Result<
      (CrmGoalPeriodResult & {
        goal: { ownerUserId: string | null; teamId: string | null }
      })[]
    >
  > {
    try {
      const results = await prisma.crmGoalPeriodResult.findMany({
        where: {
          workspaceId: filter.workspaceId,
          ...(filter.goalId ? { goalId: filter.goalId } : {}),
          ...(filter.userIds
            ? { goal: { ownerUserId: { in: filter.userIds } } }
            : {}),
        },
        include: { goal: { select: { ownerUserId: true, teamId: true } } },
        orderBy: { periodStart: 'desc' },
        take: filter.limit,
      })
      return ok(results)
    } catch (error) {
      return err(dbError('Failed to list goal results', error))
    }
  },

  /** Start of the last period already snapshotted, per goal. */
  async latestResultStarts(
    goalIds: string[],
  ): Promise<Result<Map<string, Date>>> {
    try {
      const rows = await prisma.crmGoalPeriodResult.groupBy({
        by: ['goalId'],
        where: { goalId: { in: goalIds } },
        _max: { periodStart: true },
      })
      const map = new Map<string, Date>()
      for (const row of rows) {
        if (row._max.periodStart) map.set(row.goalId, row._max.periodStart)
      }
      return ok(map)
    } catch (error) {
      return err(dbError('Failed to read latest goal results', error))
    }
  },

  /** Idempotent: a period already closed keeps its first snapshot. */
  async createResults(rows: ResultData[]): Promise<Result<number>> {
    if (rows.length === 0) return ok(0)
    try {
      const created = await prisma.crmGoalPeriodResult.createMany({
        data: rows,
        skipDuplicates: true,
      })
      return ok(created.count)
    } catch (error) {
      return err(dbError('Failed to save goal results', error))
    }
  },

  /** Thresholds already announced for each goal in its current period. */
  async listSentThresholds(
    keys: { goalId: string; periodStart: Date }[],
  ): Promise<Result<Map<string, Set<number>>>> {
    if (keys.length === 0) return ok(new Map())
    try {
      const rows = await prisma.crmGoalAlert.findMany({
        where: {
          OR: keys.map((key) => ({
            goalId: key.goalId,
            periodStart: key.periodStart,
          })),
        },
        select: { goalId: true, periodStart: true, threshold: true },
      })
      const map = new Map<string, Set<number>>()
      for (const row of rows) {
        const key = alertKey(row.goalId, row.periodStart)
        const set = map.get(key) ?? new Set<number>()
        set.add(row.threshold)
        map.set(key, set)
      }
      return ok(map)
    } catch (error) {
      return err(dbError('Failed to read goal alerts', error))
    }
  },

  /**
   * Claims one threshold for a goal period. `true` only for the caller that
   * created the row, so two overlapping runs never announce it twice.
   */
  async claimAlert(data: {
    workspaceId: string
    goalId: string
    periodStart: Date
    threshold: number
  }): Promise<Result<boolean>> {
    try {
      const created = await prisma.crmGoalAlert.createMany({
        data: [data],
        skipDuplicates: true,
      })
      return ok(created.count === 1)
    } catch (error) {
      return err(dbError('Failed to claim goal alert', error))
    }
  },

  /** Records thresholds that are skipped, not announced. */
  async recordAlerts(
    data: {
      workspaceId: string
      goalId: string
      periodStart: Date
      threshold: number
    }[],
  ): Promise<Result<void>> {
    if (data.length === 0) return ok(undefined)
    try {
      await prisma.crmGoalAlert.createMany({ data, skipDuplicates: true })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to record goal alerts', error))
    }
  },
}

export function alertKey(goalId: string, periodStart: Date): string {
  return `${goalId}:${periodStart.getTime()}`
}
