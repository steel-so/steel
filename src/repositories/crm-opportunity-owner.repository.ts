import { pickRoundRobinUser } from '@/src/lib/crm-opportunity-owner'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

export const CrmOpportunityOwnerRepository = {
  /** Account owners of the opportunity's company and of the contact's company. */
  async findAccountOwners(
    workspaceId: string,
    refs: { companyId?: string | null; pointOfContactId?: string | null },
  ): Promise<
    Result<{
      companyAccountOwnerId: string | null
      contactCompanyAccountOwnerId: string | null
    }>
  > {
    try {
      const [company, person] = await Promise.all([
        refs.companyId
          ? prisma.crmCompany.findFirst({
              where: { id: refs.companyId, workspaceId, deletedAt: null },
              select: { accountOwnerId: true },
            })
          : null,
        refs.pointOfContactId
          ? prisma.crmPerson.findFirst({
              where: {
                id: refs.pointOfContactId,
                workspaceId,
                deletedAt: null,
              },
              select: { company: { select: { accountOwnerId: true } } },
            })
          : null,
      ])
      return ok({
        companyAccountOwnerId: company?.accountOwnerId ?? null,
        contactCompanyAccountOwnerId: person?.company?.accountOwnerId ?? null,
      })
    } catch (error) {
      return err(dbError('Failed to find account owners', error))
    }
  },

  async findProductOwners(
    workspaceId: string,
    productIds: string[],
  ): Promise<Result<Map<string, string | null>>> {
    try {
      const products = await prisma.crmProduct.findMany({
        where: { workspaceId, id: { in: productIds }, deletedAt: null },
        select: { id: true, ownerId: true },
      })
      return ok(new Map(products.map((p) => [p.id, p.ownerId])))
    } catch (error) {
      return err(dbError('Failed to find product owners', error))
    }
  },

  /** Of `userIds`, those still members of the workspace and not leaving the platform. */
  async filterActiveMembers(
    workspaceId: string,
    userIds: string[],
  ): Promise<Result<string[]>> {
    try {
      const memberships = await prisma.membership.findMany({
        where: {
          workspaceId,
          userId: { in: userIds },
          user: { deletionScheduledAt: null },
        },
        select: { userId: true },
      })
      const active = new Set(memberships.map((m) => m.userId))
      return ok(userIds.filter((id) => active.has(id)))
    } catch (error) {
      return err(dbError('Failed to filter active members', error))
    }
  },

  /**
   * Picks the next user of the rotation and records the assignment in the same
   * transaction. A transaction-scoped advisory lock per workspace and scope
   * serialises concurrent picks, so two simultaneous creates never get the
   * same user.
   */
  async pickNext(
    workspaceId: string,
    scope: string,
    eligibleUserIds: string[],
  ): Promise<Result<string | null>> {
    if (eligibleUserIds.length === 0) return ok(null)
    try {
      const picked = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`crm-owner-rotation:${workspaceId}:${scope}`}))`
        await tx.crmOwnerRotation.createMany({
          data: eligibleUserIds.map((userId) => ({
            workspaceId,
            scope,
            userId,
          })),
          skipDuplicates: true,
        })
        const rows = await tx.crmOwnerRotation.findMany({
          where: { workspaceId, scope, userId: { in: eligibleUserIds } },
          select: { userId: true, lastAssignedAt: true, assignedCount: true },
        })
        const userId = pickRoundRobinUser(eligibleUserIds, rows)
        if (!userId) return null
        await tx.crmOwnerRotation.update({
          where: {
            workspaceId_scope_userId: { workspaceId, scope, userId },
          },
          data: { lastAssignedAt: new Date(), assignedCount: { increment: 1 } },
        })
        return userId
      })
      return ok(picked)
    } catch (error) {
      return err(dbError('Failed to pick the next rotation owner', error))
    }
  },
}
