import type { ApolloSegment } from '@prisma/client'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

export type ApolloSegmentWithCounts = ApolloSegment & {
  keywordCount: number
  activeKeywordCount: number
}

export type ApolloSegmentInput = {
  slug: string
  name: string
  synonyms: string[]
  naicsCodes: string[]
  sicCodes: string[]
  active?: boolean
}

/**
 * Pure Prisma access to the GLOBAL Apollo segment catalog (no `workspaceId`
 * on purpose: the taxonomy is platform data shared by all workspaces).
 */
export const ApolloSegmentRepository = {
  /**
   * Creates the segment, or — when the slug exists — leaves it as it is, so
   * re-running the seed never overwrites an admin's edit or review state.
   */
  async createIfMissing(
    data: ApolloSegmentInput,
  ): Promise<Result<ApolloSegment>> {
    try {
      return ok(
        await prisma.apolloSegment.upsert({
          where: { slug: data.slug },
          create: data,
          update: {},
        }),
      )
    } catch (error) {
      return err(dbError('Failed to create Apollo segment', error))
    }
  },

  async list(onlyActive = false): Promise<Result<ApolloSegment[]>> {
    try {
      return ok(
        await prisma.apolloSegment.findMany({
          where: onlyActive ? { active: true } : undefined,
          orderBy: { name: 'asc' },
        }),
      )
    } catch (error) {
      return err(dbError('Failed to list Apollo segments', error))
    }
  },

  /** Every segment (reviewed or not) with how many keywords it has. */
  async listWithCounts(): Promise<Result<ApolloSegmentWithCounts[]>> {
    try {
      const rows = await prisma.apolloSegment.findMany({
        orderBy: { name: 'asc' },
        include: { keywords: { select: { status: true } } },
      })
      return ok(
        rows.map(({ keywords, ...segment }) => ({
          ...segment,
          keywordCount: keywords.length,
          activeKeywordCount: keywords.filter((k) => k.status === 'ACTIVE')
            .length,
        })),
      )
    } catch (error) {
      return err(dbError('Failed to list Apollo segments', error))
    }
  },

  async findById(id: string): Promise<Result<ApolloSegment | null>> {
    try {
      return ok(await prisma.apolloSegment.findUnique({ where: { id } }))
    } catch (error) {
      return err(dbError('Failed to find Apollo segment', error))
    }
  },

  async update(
    id: string,
    data: Partial<Omit<ApolloSegmentInput, 'slug'>>,
  ): Promise<Result<ApolloSegment>> {
    try {
      return ok(await prisma.apolloSegment.update({ where: { id }, data }))
    } catch (error) {
      return err(dbError('Failed to update Apollo segment', error))
    }
  },
}
