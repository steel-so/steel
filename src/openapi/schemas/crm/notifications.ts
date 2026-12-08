import { z } from 'zod'
import {
  CRM_NOTIFICATION_KIND_IDS,
  type CrmNotificationKindId,
} from '@/src/lib/crm-notification-catalog'
import { dto } from '../../common'

/** DTOs do catálogo de notificações do CRM (`types/crm-notification.d.ts`). */

const Kind = z.enum(
  CRM_NOTIFICATION_KIND_IDS as unknown as [
    CrmNotificationKindId,
    ...CrmNotificationKindId[],
  ],
)

export const CrmNotificationPreferenceDTO = dto(
  'CrmNotificationPreference',
  z.object({
    kind: Kind,
    label: z.string(),
    description: z.string(),
    severity: z.enum(['info', 'success', 'warning', 'critical']),
    urgent: z.boolean().meta({
      description: 'Tipos urgentes ignoram o horário de silêncio.',
    }),
    inApp: z.boolean(),
    email: z.boolean(),
    mandatory: z.boolean().meta({
      description:
        'O gestor tornou o tipo obrigatório: não pode ser silenciado.',
    }),
    disabledByManager: z.boolean().meta({
      description: 'O gestor desativou o tipo para o workspace inteiro.',
    }),
  }),
)

export const CrmNotificationLimitsDTO = dto(
  'CrmNotificationLimits',
  z.object({
    workspaceId: z.string(),
    crmNotificationsEnabled: z.boolean(),
    disabledNotificationKinds: z.array(Kind),
    mandatoryNotificationKinds: z.array(Kind),
    crmNotificationDailyCapPerUser: z.number().int().meta({ example: 50 }),
    crmNotificationQuietStart: z.string().nullable().meta({ example: '22:00' }),
    crmNotificationQuietEnd: z.string().nullable().meta({ example: '07:00' }),
    notifyManagersOnStageAuto: z.boolean(),
    proposalPendingDays: z.number().int().meta({ example: 3 }),
    isDefault: z.boolean(),
    updatedAt: z.iso.datetime().nullable(),
  }),
)
