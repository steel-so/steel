import { z } from 'zod'
import {
  CrmGoalMetricEnum,
  CrmGoalPeriodicityEnum,
  CrmGoalScopeEnum,
} from '@/src/schemas/crm-goal.schema'
import { dto } from '../../common'

/** DTOs das metas comerciais (`types/crm-goal.d.ts`). */

const PaceEnum = z.enum([
  'NOT_STARTED',
  'DONE',
  'ENDED',
  'AHEAD',
  'ON_TRACK',
  'BEHIND',
])

export const CrmGoalProgressDTO = dto(
  'CrmGoalProgress',
  z.object({
    id: z.string(),
    workspaceId: z.string(),
    name: z.string().nullable(),
    metric: CrmGoalMetricEnum,
    scope: CrmGoalScopeEnum,
    ownerUserId: z.string().nullable(),
    ownerName: z.string().nullable(),
    teamId: z.string().nullable().meta({
      description: 'Equipe (a mesma do módulo Comunicação) das metas `TEAM`.',
    }),
    teamName: z.string().nullable(),
    periodicity: CrmGoalPeriodicityEnum,
    target: z.number().meta({ example: 10 }),
    customStartsAt: z.iso.datetime().nullable(),
    customEndsAt: z.iso.datetime().nullable(),
    active: z.boolean(),
    legacyQuotaId: z.string().nullable().meta({
      description: 'Cota que originou a meta, quando veio da migração.',
    }),
    createdById: z.string(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    canManage: z.boolean().meta({
      description: 'O solicitante pode editar ou excluir a meta.',
    }),
    periodStart: z.iso.datetime(),
    periodEnd: z.iso.datetime(),
    achieved: z.number().meta({ example: 8 }),
    pct: z.number().int().meta({ example: 80 }),
    remaining: z.number(),
    elapsedPct: z.number(),
    msRemaining: z.number(),
    daysRemaining: z.number().int(),
    hoursRemaining: z.number().int(),
    timeRemainingLabel: z.string().meta({ example: '3 dias' }),
    pace: PaceEnum,
    contributors: z
      .array(
        z.object({
          userId: z.string(),
          name: z.string(),
          achieved: z.number(),
        }),
      )
      .meta({
        description: 'Membros de uma meta de equipe, do maior ao menor.',
      }),
  }),
)

const StreakShape = {
  current: z.number().int(),
  best: z.number().int(),
  reached: z.number().int(),
  total: z.number().int(),
}

export const CrmGoalHistoryDTO = dto(
  'CrmGoalHistory',
  z.object({
    results: z.array(
      z.object({
        id: z.string(),
        goalId: z.string(),
        metric: CrmGoalMetricEnum,
        periodStart: z.iso.datetime(),
        periodEnd: z.iso.datetime(),
        target: z.number(),
        achieved: z.number(),
        pct: z.number().int(),
        reached: z.boolean(),
        closedAt: z.iso.datetime(),
      }),
    ),
    streak: z.object(StreakShape),
    perUser: z.array(
      z.object({ userId: z.string(), name: z.string(), ...StreakShape }),
    ),
  }),
)

export const CrmGoalRankingDTO = dto(
  'CrmGoalRanking',
  z.object({
    metric: CrmGoalMetricEnum,
    periodicity: CrmGoalPeriodicityEnum,
    periodStart: z.iso.datetime(),
    periodEnd: z.iso.datetime(),
    rows: z.array(
      z.object({
        userId: z.string(),
        name: z.string(),
        achieved: z.number(),
        target: z.number().nullable(),
        pct: z.number().int().nullable(),
      }),
    ),
  }),
)

export const CrmGoalTeamOptionDTO = dto(
  'CrmGoalTeamOption',
  z.object({
    id: z.string(),
    name: z.string(),
    memberIds: z.array(z.string()),
  }),
)
