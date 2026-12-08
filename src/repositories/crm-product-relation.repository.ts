import type { CrmProductRelationKind, Prisma } from '@prisma/client'
import {
  crmProductRelationConflict,
  crmProductRelationNotFound,
} from '@/src/errors'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

const withRelated = {
  relatedProduct: { select: { id: true, name: true } },
} satisfies Prisma.CrmProductRelationInclude

export type CrmProductRelationRow = Prisma.CrmProductRelationGetPayload<{
  include: typeof withRelated
}>

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'P2002'
}

export const CrmProductRelationRepository = {
  /** Relations that start at `productId`, oldest first. */
  async listByProduct(
    workspaceId: string,
    productId: string,
  ): Promise<Result<CrmProductRelationRow[]>> {
    try {
      const rows = await prisma.crmProductRelation.findMany({
        where: { workspaceId, productId },
        include: withRelated,
        orderBy: { createdAt: 'asc' },
      })
      return ok(rows)
    } catch (error) {
      return err(dbError('Failed to list product relations', error))
    }
  },

  /** Every relation of the workspace whose two products are still live. */
  async listByWorkspace(
    workspaceId: string,
  ): Promise<Result<CrmProductRelationRow[]>> {
    try {
      const rows = await prisma.crmProductRelation.findMany({
        where: {
          workspaceId,
          product: { deletedAt: null },
          relatedProduct: { deletedAt: null },
        },
        include: withRelated,
      })
      return ok(rows)
    } catch (error) {
      return err(
        dbError('Failed to list the workspace product relations', error),
      )
    }
  },

  async findById(
    id: string,
    workspaceId: string,
    productId: string,
  ): Promise<Result<CrmProductRelationRow>> {
    try {
      const row = await prisma.crmProductRelation.findFirst({
        where: { id, workspaceId, productId },
        include: withRelated,
      })
      if (!row) return err(crmProductRelationNotFound())
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to find the product relation', error))
    }
  },

  async create(data: {
    workspaceId: string
    productId: string
    relatedProductId: string
    relation: CrmProductRelationKind
    minContractAgeDays?: number | null
    note?: string | null
    createdById: string
  }): Promise<Result<CrmProductRelationRow>> {
    try {
      const row = await prisma.crmProductRelation.create({
        data,
        include: withRelated,
      })
      return ok(row)
    } catch (error) {
      if (isUniqueViolation(error)) return err(crmProductRelationConflict())
      return err(dbError('Failed to create the product relation', error))
    }
  },

  async update(
    id: string,
    data: {
      relation?: CrmProductRelationKind
      minContractAgeDays?: number | null
      note?: string | null
    },
  ): Promise<Result<CrmProductRelationRow>> {
    try {
      const row = await prisma.crmProductRelation.update({
        where: { id },
        data,
        include: withRelated,
      })
      return ok(row)
    } catch (error) {
      if (isUniqueViolation(error)) return err(crmProductRelationConflict())
      return err(dbError('Failed to update the product relation', error))
    }
  },

  async remove(id: string): Promise<Result<void>> {
    try {
      await prisma.crmProductRelation.delete({ where: { id } })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to delete the product relation', error))
    }
  },
}
