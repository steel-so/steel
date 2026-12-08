import type { CrmPriceList, CrmPriceListItem } from '@prisma/client'
import { notFound } from '@/src/errors'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

type PriceListWithItems = CrmPriceList & { items: CrmPriceListItem[] }

export const CrmPriceListRepository = {
  async listByWorkspace(
    workspaceId: string,
  ): Promise<Result<PriceListWithItems[]>> {
    try {
      const lists = await prisma.crmPriceList.findMany({
        where: { workspaceId, deletedAt: null },
        include: { items: true },
        orderBy: { createdAt: 'asc' },
      })
      return ok(lists)
    } catch (error) {
      return err(dbError('Failed to list CRM price lists', error))
    }
  },

  async findById(
    id: string,
    workspaceId: string,
  ): Promise<Result<PriceListWithItems>> {
    try {
      const list = await prisma.crmPriceList.findFirst({
        where: { id, workspaceId, deletedAt: null },
        include: { items: true },
      })
      if (!list) return err(notFound('CrmPriceList'))
      return ok(list)
    } catch (error) {
      return err(dbError('Failed to find CRM price list', error))
    }
  },

  async create(data: {
    workspaceId: string
    createdById: string
    name: string
    currency?: string
    active?: boolean
    validFrom?: Date
    validUntil?: Date
  }): Promise<Result<PriceListWithItems>> {
    try {
      const list = await prisma.crmPriceList.create({
        data,
        include: { items: true },
      })
      return ok(list)
    } catch (error) {
      return err(dbError('Failed to create CRM price list', error))
    }
  },

  async update(
    id: string,
    data: {
      name?: string
      currency?: string
      active?: boolean
      validFrom?: Date | null
      validUntil?: Date | null
    },
  ): Promise<Result<PriceListWithItems>> {
    try {
      const list = await prisma.crmPriceList.update({
        where: { id },
        data,
        include: { items: true },
      })
      return ok(list)
    } catch (error) {
      return err(dbError('Failed to update CRM price list', error))
    }
  },

  async softDelete(id: string): Promise<Result<void>> {
    try {
      await prisma.crmPriceList.update({
        where: { id },
        data: { deletedAt: new Date() },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to delete CRM price list', error))
    }
  },

  async replaceItems(
    priceListId: string,
    items: {
      productId: string
      price: number
      validFrom?: Date | null
      validUntil?: Date | null
    }[],
  ): Promise<Result<PriceListWithItems>> {
    try {
      const [, , list] = await prisma.$transaction([
        prisma.crmPriceListItem.deleteMany({ where: { priceListId } }),
        prisma.crmPriceListItem.createMany({
          data: items.map((item) => ({ ...item, priceListId })),
        }),
        prisma.crmPriceList.findUniqueOrThrow({
          where: { id: priceListId },
          include: { items: true },
        }),
      ])
      return ok(list)
    } catch (error) {
      return err(dbError('Failed to replace CRM price list items', error))
    }
  },

  /** Entries for `productIds` in one list (resolution input). */
  async listEntries(
    priceListId: string,
    productIds: string[],
  ): Promise<Result<CrmPriceListItem[]>> {
    try {
      const items = await prisma.crmPriceListItem.findMany({
        where: { priceListId, productId: { in: productIds } },
      })
      return ok(items)
    } catch (error) {
      return err(dbError('Failed to list CRM price list entries', error))
    }
  },
}
