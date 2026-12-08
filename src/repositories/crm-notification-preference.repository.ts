import type { CrmNotificationPreference } from '@prisma/client'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

export const CrmNotificationPreferenceRepository = {
  /** Every catalog preference the user saved in the workspace. */
  async listByUser(
    workspaceId: string,
    userId: string,
  ): Promise<Result<CrmNotificationPreference[]>> {
    try {
      const rows = await prisma.crmNotificationPreference.findMany({
        where: { workspaceId, userId },
        orderBy: { kind: 'asc' },
      })
      return ok(rows)
    } catch (error) {
      return err(dbError('Failed to list CRM notification preferences', error))
    }
  },

  /** The saved rows of one catalog kind for a set of users. */
  async listByKind(
    workspaceId: string,
    kind: string,
    userIds: string[],
  ): Promise<Result<CrmNotificationPreference[]>> {
    if (userIds.length === 0) return ok([])
    try {
      const rows = await prisma.crmNotificationPreference.findMany({
        where: { workspaceId, kind, userId: { in: userIds } },
      })
      return ok(rows)
    } catch (error) {
      return err(dbError('Failed to list CRM notification preferences', error))
    }
  },

  /** Upserts the given kinds in one transaction; only sent fields change. */
  async upsertMany(
    workspaceId: string,
    userId: string,
    items: { kind: string; inApp?: boolean; email?: boolean }[],
  ): Promise<Result<number>> {
    try {
      const saved = await prisma.$transaction(
        items.map((item) =>
          prisma.crmNotificationPreference.upsert({
            where: {
              userId_workspaceId_kind: {
                userId,
                workspaceId,
                kind: item.kind,
              },
            },
            create: {
              userId,
              workspaceId,
              kind: item.kind,
              inApp: item.inApp ?? true,
              email: item.email ?? null,
            },
            update: {
              ...(item.inApp === undefined ? {} : { inApp: item.inApp }),
              ...(item.email === undefined ? {} : { email: item.email }),
            },
          }),
        ),
      )
      return ok(saved.length)
    } catch (error) {
      return err(dbError('Failed to save CRM notification preferences', error))
    }
  },
}
