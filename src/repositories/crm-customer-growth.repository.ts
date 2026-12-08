import type {
  CrmCustomerContractStatus,
  CrmOpportunityKind,
  CrmRenewalStatus,
  Prisma,
} from '@prisma/client'
import type { PriceListEntry } from '@/src/lib/crm-price-resolution'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

const opportunityInclude = {
  stage: { select: { id: true, name: true, category: true } },
  owner: { select: { id: true, name: true } },
  product: { select: { id: true, name: true } },
} satisfies Prisma.CrmOpportunityInclude

export type CrmCustomerOpportunityRow = Prisma.CrmOpportunityGetPayload<{
  include: typeof opportunityInclude
}>

const renewalInclude = {
  customer: {
    select: {
      id: true,
      status: true,
      personId: true,
      companyId: true,
      accountOwnerId: true,
      accountOwner: { select: { id: true, name: true } },
      person: { select: { name: true } },
      company: {
        select: {
          name: true,
          accountOwnerId: true,
          accountOwner: { select: { id: true, name: true } },
        },
      },
    },
  },
  renewalOpportunities: {
    select: { id: true, renewalTermEnd: true },
    orderBy: { createdAt: 'desc' },
    take: 1,
  },
} satisfies Prisma.CrmCustomerContractInclude

export type CrmRenewalContractRow = Prisma.CrmCustomerContractGetPayload<{
  include: typeof renewalInclude
}>

const PAIRS_LIMIT = 50000

export const CrmCustomerGrowthRepository = {
  /** Every live deal of the customer, newest first. */
  async listOpportunities(
    workspaceId: string,
    customerId: string,
  ): Promise<Result<CrmCustomerOpportunityRow[]>> {
    try {
      const rows = await prisma.crmOpportunity.findMany({
        where: { workspaceId, customerId, deletedAt: null },
        include: opportunityInclude,
        orderBy: { createdAt: 'desc' },
      })
      return ok(rows)
    } catch (error) {
      return err(dbError('Failed to list the deals of a customer', error))
    }
  },

  /** An OPEN deal of the same customer, kind and product. */
  async findOpenByCustomerKindProduct(
    workspaceId: string,
    customerId: string,
    kind: CrmOpportunityKind,
    productId: string,
  ): Promise<Result<{ id: string } | null>> {
    try {
      const row = await prisma.crmOpportunity.findFirst({
        where: {
          workspaceId,
          customerId,
          kind,
          productId,
          deletedAt: null,
          stage: { category: 'OPEN' },
        },
        select: { id: true },
      })
      return ok(row)
    } catch (error) {
      return err(
        dbError('Failed to look up the open deal of a customer', error),
      )
    }
  },

  /**
   * Products the customer is negotiating right now: in an OPEN deal linked to
   * the customer, to its company or to its person, as primary product or line
   * item.
   */
  async listNegotiatingProductIds(
    workspaceId: string,
    customer: {
      id: string
      companyId: string | null
      personId: string | null
    },
  ): Promise<Result<Set<string>>> {
    try {
      const or: Prisma.CrmOpportunityWhereInput[] = [
        { customerId: customer.id },
      ]
      if (customer.companyId) or.push({ companyId: customer.companyId })
      if (customer.personId) or.push({ pointOfContactId: customer.personId })
      const rows = await prisma.crmOpportunity.findMany({
        where: {
          workspaceId,
          deletedAt: null,
          stage: { category: 'OPEN' },
          OR: or,
        },
        select: {
          productId: true,
          lineItems: { select: { productId: true } },
        },
      })
      const ids = new Set<string>()
      for (const row of rows) {
        if (row.productId) ids.add(row.productId)
        for (const item of row.lineItems) {
          if (item.productId) ids.add(item.productId)
        }
      }
      return ok(ids)
    } catch (error) {
      return err(dbError('Failed to list the products in negotiation', error))
    }
  },

  /** Contracts that still count as held by the customer (the caller drops the ended). */
  async listHoldings(
    workspaceId: string,
    customerId: string,
  ): Promise<
    Result<{ productId: string; startDate: Date; endDate: Date | null }[]>
  > {
    try {
      const rows = await prisma.crmCustomerContract.findMany({
        where: {
          workspaceId,
          customerId,
          status: 'ACTIVE',
          productId: { not: null },
        },
        select: { productId: true, startDate: true, endDate: true },
      })
      return ok(
        rows.flatMap((row) =>
          row.productId
            ? [
                {
                  productId: row.productId,
                  startDate: row.startDate,
                  endDate: row.endDate,
                },
              ]
            : [],
        ),
      )
    } catch (error) {
      return err(
        dbError('Failed to list the products held by a customer', error),
      )
    }
  },

  /** (customer, product) of every contract that was not canceled. */
  async listPurchasePairs(
    workspaceId: string,
  ): Promise<Result<{ customerId: string; productId: string }[]>> {
    try {
      const rows = await prisma.crmCustomerContract.findMany({
        where: {
          workspaceId,
          status: { not: 'CANCELED' },
          productId: { not: null },
        },
        select: { customerId: true, productId: true },
        distinct: ['customerId', 'productId'],
        take: PAIRS_LIMIT,
      })
      return ok(
        rows.flatMap((row) =>
          row.productId
            ? [{ customerId: row.customerId, productId: row.productId }]
            : [],
        ),
      )
    } catch (error) {
      return err(
        dbError('Failed to list the purchases of the workspace', error),
      )
    }
  },

  /** Price-list entries for the products, oldest list first. */
  async listPriceEntries(
    workspaceId: string,
    productIds: string[],
  ): Promise<Result<PriceListEntry[]>> {
    if (productIds.length === 0) return ok([])
    try {
      const rows = await prisma.crmPriceListItem.findMany({
        where: {
          productId: { in: productIds },
          priceList: { workspaceId, deletedAt: null },
        },
        include: { priceList: true },
        orderBy: { priceList: { createdAt: 'asc' } },
      })
      return ok(
        rows.map((row) => ({
          priceListId: row.priceListId,
          productId: row.productId,
          price: Number(row.price),
          currency: row.priceList.currency,
          validFrom: row.validFrom,
          validUntil: row.validUntil,
          listValidFrom: row.priceList.validFrom,
          listValidUntil: row.priceList.validUntil,
          listActive: row.priceList.active,
        })),
      )
    } catch (error) {
      return err(dbError('Failed to list the price list entries', error))
    }
  },

  // --- renewals ---

  async listRenewalContracts(
    workspaceId: string,
    statuses: CrmCustomerContractStatus[],
  ): Promise<Result<CrmRenewalContractRow[]>> {
    try {
      const rows = await prisma.crmCustomerContract.findMany({
        where: {
          workspaceId,
          status: { in: statuses },
          OR: [{ renewalDate: { not: null } }, { endDate: { not: null } }],
        },
        include: renewalInclude,
      })
      return ok(rows)
    } catch (error) {
      return err(dbError('Failed to list the contracts up for renewal', error))
    }
  },

  /** Contracts whose renewal was decided since `since`. */
  async listResolvedRenewals(
    workspaceId: string,
    since: Date,
  ): Promise<Result<{ value: number; renewalStatus: CrmRenewalStatus }[]>> {
    try {
      const rows = await prisma.crmCustomerContract.findMany({
        where: {
          workspaceId,
          renewalResolvedAt: { gte: since },
          renewalStatus: { in: ['RENEWED', 'NOT_RENEWED', 'CHURNED'] },
        },
        select: { value: true, renewalStatus: true },
      })
      return ok(
        rows.map((row) => ({
          value: Number(row.value),
          renewalStatus: row.renewalStatus,
        })),
      )
    } catch (error) {
      return err(dbError('Failed to list the resolved renewals', error))
    }
  },

  async findRenewalOpportunity(
    contractId: string,
    termEnd: Date,
  ): Promise<Result<{ id: string } | null>> {
    try {
      const row = await prisma.crmOpportunity.findFirst({
        where: { renewalContractId: contractId, renewalTermEnd: termEnd },
        select: { id: true },
      })
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to look up the renewal deal', error))
    }
  },
}
