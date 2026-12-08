import type {
  CrmNotificationEvent,
  CrmNotificationEventStatus,
} from '@prisma/client'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

export interface CrmNotificationEventInput {
  workspaceId: string
  userId: string
  kind: string
  entityId: string
  windowKey: string
  status: CrmNotificationEventStatus
  inApp: boolean
  email: boolean
  title: string
  body: string
  href: string | null
  deliverAt?: Date | null
  deliveredAt?: Date | null
}

export interface CrmNotificationContact {
  id: string
  name: string
  email: string
}

/**
 * The CRM notification ledger: one row per (user, kind, entity, window). The
 * unique key is the dedupe, the DELIVERED rows of the day are the cap counter
 * and the DEFERRED rows are the queue of notices held by quiet hours.
 */
export const CrmNotificationEventRepository = {
  /**
   * Inserts the row unless its (user, kind, entity, window) already exists.
   * Resolves to `false` for a duplicate, which is how callers dedupe.
   */
  async createIfAbsent(
    input: CrmNotificationEventInput,
  ): Promise<Result<boolean>> {
    try {
      const created = await prisma.crmNotificationEvent.createMany({
        data: [input],
        skipDuplicates: true,
      })
      return ok(created.count === 1)
    } catch (error) {
      return err(dbError('Failed to record the CRM notification', error))
    }
  },

  /** Notices delivered to the user since `since` (the daily cap counter). */
  async countDeliveredSince(
    workspaceId: string,
    userId: string,
    since: Date,
  ): Promise<Result<number>> {
    try {
      const count = await prisma.crmNotificationEvent.count({
        where: {
          workspaceId,
          userId,
          status: 'DELIVERED',
          deliveredAt: { gte: since },
        },
      })
      return ok(count)
    } catch (error) {
      return err(dbError('Failed to count CRM notifications', error))
    }
  },

  /** Notices grouped into the digest since `since`. */
  async countDigestedSince(
    workspaceId: string,
    userId: string,
    since: Date,
  ): Promise<Result<number>> {
    try {
      const count = await prisma.crmNotificationEvent.count({
        where: {
          workspaceId,
          userId,
          status: 'DIGESTED',
          createdAt: { gte: since },
        },
      })
      return ok(count)
    } catch (error) {
      return err(dbError('Failed to count digested CRM notifications', error))
    }
  },

  /** Deferred notices whose quiet hours are over. */
  async listDue(
    now: Date,
    limit: number,
  ): Promise<Result<CrmNotificationEvent[]>> {
    try {
      const rows = await prisma.crmNotificationEvent.findMany({
        where: { status: 'DEFERRED', deliverAt: { lte: now } },
        orderBy: { deliverAt: 'asc' },
        take: limit,
      })
      return ok(rows)
    } catch (error) {
      return err(dbError('Failed to list deferred CRM notifications', error))
    }
  },

  /**
   * Moves a DEFERRED row to `status`. Resolves to `false` when another
   * worker already took it, so a notice is released exactly once.
   */
  async claimDeferred(
    id: string,
    status: 'DELIVERED' | 'DIGESTED',
    now: Date,
  ): Promise<Result<boolean>> {
    try {
      const updated = await prisma.crmNotificationEvent.updateMany({
        where: { id, status: 'DEFERRED' },
        data: {
          status,
          deliveredAt: status === 'DELIVERED' ? now : null,
          deliverAt: null,
        },
      })
      return ok(updated.count === 1)
    } catch (error) {
      return err(dbError('Failed to release a CRM notification', error))
    }
  },

  /** Refreshes the day's digest row (title, body, unread again). */
  async refreshDigest(input: {
    workspaceId: string
    userId: string
    dedupeKey: string
    title: string
    body: string
  }): Promise<Result<number>> {
    try {
      const updated = await prisma.notification.updateMany({
        where: {
          workspaceId: input.workspaceId,
          userId: input.userId,
          dedupeKey: input.dedupeKey,
        },
        data: { title: input.title, body: input.body, readAt: null },
      })
      return ok(updated.count)
    } catch (error) {
      return err(dbError('Failed to refresh the CRM digest', error))
    }
  },

  /** Name and e-mail of the users, for the e-mail channel. */
  async listContacts(
    userIds: string[],
  ): Promise<Result<CrmNotificationContact[]>> {
    if (userIds.length === 0) return ok([])
    try {
      const rows = await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true, email: true },
      })
      return ok(rows)
    } catch (error) {
      return err(dbError('Failed to load notification contacts', error))
    }
  },

  /** Workspace name and slug, for e-mail links. */
  async findWorkspaceLabel(
    workspaceId: string,
  ): Promise<Result<{ name: string; slug: string } | null>> {
    try {
      const row = await prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { name: true, slug: true },
      })
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to load the workspace', error))
    }
  },
}
