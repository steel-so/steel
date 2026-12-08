import { z } from 'zod'
import {
  CRM_NOTIFICATION_DAILY_CAP_MAX,
  CRM_NOTIFICATION_KIND_IDS,
} from '@/src/lib/crm-notification-catalog'
import { isValidClock } from '@/src/lib/crm-notification-policy'

export const CrmNotificationKindSchema = z.enum(CRM_NOTIFICATION_KIND_IDS, {
  error: 'Tipo de notificação inválido',
})

export const CrmNotificationPreferenceItemSchema = z
  .object({
    kind: CrmNotificationKindSchema,
    inApp: z.boolean().optional(),
    email: z.boolean().optional(),
  })
  .refine((item) => item.inApp !== undefined || item.email !== undefined, {
    message: 'Informe inApp ou email',
  })

export const UpdateCrmNotificationPreferencesSchema = z.object({
  preferences: z.array(CrmNotificationPreferenceItemSchema).min(1).max(50),
})

export type UpdateCrmNotificationPreferencesDTO = z.infer<
  typeof UpdateCrmNotificationPreferencesSchema
>

const ClockSchema = z
  .string()
  .refine(isValidClock, 'Use o formato HH:mm (ex.: 22:00)')

export const CRM_NOTIFICATION_PROPOSAL_PENDING_DAYS_MAX = 60

/**
 * Manager limits. The quiet hours are set (or cleared) as a pair: sending only
 * one of the two is rejected, and `null` for both turns them off.
 */
export const UpdateCrmNotificationLimitsSchema = z
  .object({
    crmNotificationsEnabled: z.boolean().optional(),
    disabledNotificationKinds: z.array(CrmNotificationKindSchema).optional(),
    mandatoryNotificationKinds: z.array(CrmNotificationKindSchema).optional(),
    crmNotificationDailyCapPerUser: z
      .number()
      .int('Informe um número inteiro')
      .min(1, 'O limite mínimo é 1 aviso por dia')
      .max(
        CRM_NOTIFICATION_DAILY_CAP_MAX,
        `O limite máximo é ${CRM_NOTIFICATION_DAILY_CAP_MAX} avisos por dia`,
      )
      .optional(),
    crmNotificationQuietStart: ClockSchema.nullable().optional(),
    crmNotificationQuietEnd: ClockSchema.nullable().optional(),
    notifyManagersOnStageAuto: z.boolean().optional(),
    proposalPendingDays: z
      .number()
      .int('Informe um número inteiro de dias')
      .min(1, 'O mínimo é 1 dia')
      .max(
        CRM_NOTIFICATION_PROPOSAL_PENDING_DAYS_MAX,
        `O máximo é ${CRM_NOTIFICATION_PROPOSAL_PENDING_DAYS_MAX} dias`,
      )
      .optional(),
  })
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), {
    message: 'Informe ao menos uma configuração',
  })
  .refine(
    (dto) =>
      (dto.crmNotificationQuietStart === undefined) ===
      (dto.crmNotificationQuietEnd === undefined),
    {
      message: 'Informe o início e o fim do horário de silêncio juntos',
      path: ['crmNotificationQuietStart'],
    },
  )
  .refine(
    (dto) =>
      (dto.crmNotificationQuietStart === null) ===
      (dto.crmNotificationQuietEnd === null),
    {
      message: 'Limpe o início e o fim do horário de silêncio juntos',
      path: ['crmNotificationQuietStart'],
    },
  )
  .refine(
    (dto) =>
      !(dto.disabledNotificationKinds ?? []).some((kind) =>
        (dto.mandatoryNotificationKinds ?? []).includes(kind),
      ),
    {
      message: 'Um tipo não pode ser desativado e obrigatório ao mesmo tempo',
      path: ['mandatoryNotificationKinds'],
    },
  )

export type UpdateCrmNotificationLimitsDTO = z.infer<
  typeof UpdateCrmNotificationLimitsSchema
>
