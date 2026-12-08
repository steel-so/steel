import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

/** The notification columns of `CrmSettings` (the manager's limits). */
export interface CrmNotificationLimitsRow {
  crmNotificationsEnabled: boolean
  disabledNotificationKinds: string[]
  mandatoryNotificationKinds: string[]
  crmNotificationDailyCapPerUser: number
  crmNotificationQuietStart: string | null
  crmNotificationQuietEnd: string | null
  notifyManagersOnStageAuto: boolean
  proposalPendingDays: number
  updatedAt: Date
}

const select = {
  crmNotificationsEnabled: true,
  disabledNotificationKinds: true,
  mandatoryNotificationKinds: true,
  crmNotificationDailyCapPerUser: true,
  crmNotificationQuietStart: true,
  crmNotificationQuietEnd: true,
  notifyManagersOnStageAuto: true,
  proposalPendingDays: true,
  updatedAt: true,
} as const

export type CrmNotificationLimitsUpdate = Partial<
  Omit<CrmNotificationLimitsRow, 'updatedAt'>
>

export const CrmNotificationLimitsRepository = {
  /** `null` = the workspace never saved CRM settings (defaults apply). */
  async find(
    workspaceId: string,
  ): Promise<Result<CrmNotificationLimitsRow | null>> {
    try {
      const row = await prisma.crmSettings.findUnique({
        where: { workspaceId },
        select,
      })
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to find CRM notification limits', error))
    }
  },

  async upsert(
    workspaceId: string,
    data: CrmNotificationLimitsUpdate,
    updatedById: string,
  ): Promise<Result<CrmNotificationLimitsRow>> {
    try {
      const row = await prisma.crmSettings.upsert({
        where: { workspaceId },
        create: { workspaceId, ...data, updatedById },
        update: { ...data, updatedById },
        select,
      })
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to save CRM notification limits', error))
    }
  },
}
