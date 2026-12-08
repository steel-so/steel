import { z } from 'zod'
import { GOAL_METRIC_KEYS } from '@/src/lib/crm-goals/metrics'
import { GOAL_PERIODICITIES } from '@/src/lib/crm-goals/period'

export const CrmGoalMetricEnum = z.enum(GOAL_METRIC_KEYS)
export const CrmGoalPeriodicityEnum = z.enum(GOAL_PERIODICITIES)
export const CrmGoalScopeEnum = z.enum(['USER', 'TEAM'])

export const CRM_GOAL_TARGET_MAX = 1_000_000_000

const TargetSchema = z
  .number({ error: 'Informe o valor da meta' })
  .positive('A meta deve ser maior que zero')
  .max(CRM_GOAL_TARGET_MAX, 'Valor de meta alto demais')

const NameSchema = z.string().trim().max(80, 'Use até 80 caracteres')

const DateTimeSchema = z.iso.datetime({ offset: true })

export const CreateCrmGoalSchema = z
  .object({
    name: NameSchema.optional(),
    metric: CrmGoalMetricEnum,
    scope: CrmGoalScopeEnum.default('USER'),
    /** Defaults to the caller; only OWNER/ADMIN may name someone else. */
    ownerUserId: z.string().min(1).optional(),
    teamId: z.string().min(1).optional(),
    periodicity: CrmGoalPeriodicityEnum,
    target: TargetSchema,
    customStartsAt: DateTimeSchema.optional(),
    customEndsAt: DateTimeSchema.optional(),
  })
  .superRefine((dto, ctx) => {
    if (dto.scope === 'TEAM' && !dto.teamId) {
      ctx.addIssue({
        code: 'custom',
        path: ['teamId'],
        message: 'Escolha a equipe da meta',
      })
    }
    if (dto.scope === 'USER' && dto.teamId) {
      ctx.addIssue({
        code: 'custom',
        path: ['teamId'],
        message: 'Meta individual não tem equipe',
      })
    }
    if (!!dto.customStartsAt !== !!dto.customEndsAt) {
      ctx.addIssue({
        code: 'custom',
        path: ['customEndsAt'],
        message: 'Informe o início e o fim do intervalo',
      })
    }
    if (
      dto.customStartsAt &&
      dto.customEndsAt &&
      new Date(dto.customEndsAt) <= new Date(dto.customStartsAt)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['customEndsAt'],
        message: 'O fim deve ser depois do início',
      })
    }
  })

export type CreateCrmGoalDTO = z.infer<typeof CreateCrmGoalSchema>

export const UpdateCrmGoalSchema = z
  .object({
    name: NameSchema.nullable().optional(),
    target: TargetSchema.optional(),
    periodicity: CrmGoalPeriodicityEnum.optional(),
    active: z.boolean().optional(),
    customStartsAt: DateTimeSchema.nullable().optional(),
    customEndsAt: DateTimeSchema.nullable().optional(),
  })
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), {
    message: 'Informe ao menos um campo',
  })

export type UpdateCrmGoalDTO = z.infer<typeof UpdateCrmGoalSchema>

export const ListCrmGoalsSchema = z.object({
  /** `mine` = goals of the caller, `team` = team goals of the caller's teams. */
  view: z.enum(['all', 'mine', 'team']).default('all'),
  includeInactive: z.enum(['true', 'false']).default('false'),
})

export type ListCrmGoalsDTO = z.infer<typeof ListCrmGoalsSchema>

export const CrmGoalHistoryQuerySchema = z.object({
  goalId: z.string().min(1).optional(),
  userId: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(120).default(36),
})

export type CrmGoalHistoryQueryDTO = z.infer<typeof CrmGoalHistoryQuerySchema>

export const CrmGoalRankingQuerySchema = z.object({
  metric: CrmGoalMetricEnum,
  periodicity: CrmGoalPeriodicityEnum.default('MONTHLY'),
})

export type CrmGoalRankingQueryDTO = z.infer<typeof CrmGoalRankingQuerySchema>

export const GOAL_ALERT_THRESHOLD_MIN = 1
export const GOAL_ALERT_THRESHOLD_MAX = 100
export const GOAL_ALERT_THRESHOLDS_MAX_COUNT = 6

export const GoalAlertThresholdsSchema = z
  .array(
    z
      .number()
      .int('Use percentuais inteiros')
      .min(GOAL_ALERT_THRESHOLD_MIN, 'O mínimo é 1%')
      .max(GOAL_ALERT_THRESHOLD_MAX, 'O máximo é 100%'),
  )
  .min(1, 'Informe ao menos um percentual')
  .max(GOAL_ALERT_THRESHOLDS_MAX_COUNT, 'Use no máximo 6 percentuais')

/** Distinct, ascending: how the thresholds are stored. */
export function normalizeThresholds(values: number[]): number[] {
  return Array.from(new Set(values)).sort((a, b) => a - b)
}
