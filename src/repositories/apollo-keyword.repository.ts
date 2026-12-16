import type {
  ApolloKeyword,
  ApolloKeywordOrigin,
  ApolloKeywordStatus,
} from '@prisma/client'
import { uniqueCatalogTerms } from '@/src/lib/integrations/apollo-catalog'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

/**
 * Pure Prisma access to the GLOBAL Apollo keyword catalog. No `workspaceId`
 * anywhere: the catalog is shared by every workspace on purpose.
 */
export const ApolloKeywordRepository = {
  /**
   * Inserts the terms that are new (by normalized term) and leaves existing
   * ones untouched, so seeds and the harvest are idempotent. Returns how many
   * rows were created.
   */
  async addMany(
    terms: string[],
    origin: ApolloKeywordOrigin,
    segmentId?: string | null,
  ): Promise<Result<number>> {
    const unique = uniqueCatalogTerms(terms)
    if (unique.length === 0) return ok(0)
    try {
      const created = await prisma.apolloKeyword.createMany({
        data: unique.map((entry) => ({
          ...entry,
          origin,
          segmentId: segmentId ?? null,
        })),
        skipDuplicates: true,
      })
      return ok(created.count)
    } catch (error) {
      return err(dbError('Failed to add Apollo keywords', error))
    }
  },

  async findById(id: string): Promise<Result<ApolloKeyword | null>> {
    try {
      return ok(await prisma.apolloKeyword.findUnique({ where: { id } }))
    } catch (error) {
      return err(dbError('Failed to find Apollo keyword', error))
    }
  },

  async findByNormalized(
    normalizedTerms: string[],
  ): Promise<Result<ApolloKeyword[]>> {
    try {
      return ok(
        await prisma.apolloKeyword.findMany({
          where: { normalizedTerm: { in: normalizedTerms } },
        }),
      )
    } catch (error) {
      return err(dbError('Failed to find Apollo keywords', error))
    }
  },

  async list(filter: {
    segmentId?: string
    status?: ApolloKeywordStatus
    origin?: ApolloKeywordOrigin
    limit?: number
  }): Promise<Result<ApolloKeyword[]>> {
    try {
      return ok(
        await prisma.apolloKeyword.findMany({
          where: {
            segmentId: filter.segmentId,
            status: filter.status,
            origin: filter.origin,
          },
          orderBy: [
            { lastCount: { sort: 'desc', nulls: 'last' } },
            { term: 'asc' },
          ],
          take: filter.limit,
        }),
      )
    } catch (error) {
      return err(dbError('Failed to list Apollo keywords', error))
    }
  },

  /**
   * Keywords never counted first, then the stalest count. Only the ones not
   * counted since `staleBefore`; a keyword the admin switched off (DISABLED)
   * is locked and never returned.
   */
  async listForValidation(
    limit: number,
    staleBefore: Date,
  ): Promise<Result<ApolloKeyword[]>> {
    try {
      return ok(
        await prisma.apolloKeyword.findMany({
          where: {
            OR: [{ lastCountAt: null }, { lastCountAt: { lt: staleBefore } }],
            status: { not: 'DISABLED' },
          },
          orderBy: [
            { lastCountAt: { sort: 'asc', nulls: 'first' } },
            { id: 'asc' },
          ],
          take: limit,
        }),
      )
    } catch (error) {
      return err(dbError('Failed to list Apollo keywords to validate', error))
    }
  },

  /**
   * Stores a count: 0 turns the keyword INACTIVE, anything else ACTIVE. A
   * DISABLED keyword (switched off by the admin) is never touched, even if it
   * was switched off after the batch was read.
   */
  async recordCount(
    id: string,
    count: number,
    at: Date = new Date(),
  ): Promise<Result<ApolloKeyword>> {
    try {
      await prisma.apolloKeyword.updateMany({
        where: { id, status: { not: 'DISABLED' } },
        data: {
          lastCount: count,
          lastCountAt: at,
          status: count > 0 ? 'ACTIVE' : 'INACTIVE',
        },
      })
      return ok(
        await prisma.apolloKeyword.findUniqueOrThrow({ where: { id } }),
      )
    } catch (error) {
      return err(dbError('Failed to record Apollo keyword count', error))
    }
  },

  async update(
    id: string,
    data: { status?: ApolloKeywordStatus; segmentId?: string | null },
  ): Promise<Result<ApolloKeyword>> {
    try {
      return ok(await prisma.apolloKeyword.update({ where: { id }, data }))
    } catch (error) {
      return err(dbError('Failed to update Apollo keyword', error))
    }
  },
}
