import type {
  CrmBillingType,
  CrmCustomerContractStatus,
  CrmCustomerStatus,
  Prisma,
} from '@prisma/client'
import {
  crmCustomerConflict,
  crmCustomerContractNotFound,
  crmCustomerNotFound,
} from '@/src/errors'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

const LIST_LIMIT = 5000

const customerInclude = {
  person: {
    select: {
      id: true,
      name: true,
      emails: true,
      phones: true,
      avatar: true,
      companyId: true,
    },
  },
  company: {
    select: {
      id: true,
      name: true,
      emails: true,
      phones: true,
      accountOwnerId: true,
    },
  },
  accountOwner: { select: { id: true, name: true } },
  contracts: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.CrmCustomerInclude

export type CrmCustomerRow = Prisma.CrmCustomerGetPayload<{
  include: typeof customerInclude
}>

export type CrmCustomerDetailRow = CrmCustomerRow & {
  sourceLead: {
    id: string
    name: string
    stage: string
    closeResult: string | null
    closedAt: Date | null
  } | null
}

export type CrmCustomerContractRow = Prisma.CrmCustomerContractGetPayload<
  Record<string, never>
>

export interface CrmCustomerFilters {
  status?: CrmCustomerStatus
  q?: string
  ownerId?: string
  productId?: string
}

function whereFor(
  workspaceId: string,
  filters: CrmCustomerFilters,
): Prisma.CrmCustomerWhereInput {
  const term = filters.q?.trim()
  return {
    workspaceId,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.ownerId ? { accountOwnerId: filters.ownerId } : {}),
    ...(filters.productId
      ? {
          contracts: {
            some: { productId: filters.productId, status: 'ACTIVE' },
          },
        }
      : {}),
    ...(term
      ? {
          OR: [
            { person: { name: { contains: term, mode: 'insensitive' } } },
            { person: { emails: { has: term.toLowerCase() } } },
            { company: { name: { contains: term, mode: 'insensitive' } } },
            {
              contracts: {
                some: { name: { contains: term, mode: 'insensitive' } },
              },
            },
          ],
        }
      : {}),
  }
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'P2002'
}

export const CrmCustomerRecordRepository = {
  async list(
    workspaceId: string,
    filters: CrmCustomerFilters,
  ): Promise<Result<CrmCustomerRow[]>> {
    try {
      const rows = await prisma.crmCustomer.findMany({
        where: whereFor(workspaceId, filters),
        include: customerInclude,
        orderBy: { customerSince: 'desc' },
        take: LIST_LIMIT,
      })
      return ok(rows)
    } catch (error) {
      return err(dbError('Failed to list CRM customers', error))
    }
  },

  async counts(
    workspaceId: string,
  ): Promise<Result<{ active: number; inactive: number }>> {
    try {
      const groups = await prisma.crmCustomer.groupBy({
        by: ['status'],
        where: { workspaceId },
        _count: { _all: true },
      })
      const count = (status: CrmCustomerStatus) =>
        groups.find((group) => group.status === status)?._count._all ?? 0
      return ok({ active: count('ACTIVE'), inactive: count('INACTIVE') })
    } catch (error) {
      return err(dbError('Failed to count CRM customers', error))
    }
  },

  async findById(
    id: string,
    workspaceId: string,
  ): Promise<Result<CrmCustomerDetailRow>> {
    try {
      const row = await prisma.crmCustomer.findFirst({
        where: { id, workspaceId },
        include: {
          ...customerInclude,
          sourceLead: {
            select: {
              id: true,
              name: true,
              stage: true,
              closeResult: true,
              closedAt: true,
            },
          },
        },
      })
      if (!row) return err(crmCustomerNotFound())
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to find CRM customer', error))
    }
  },

  /** The customer already registered for this person or company, if any. */
  async findExisting(
    workspaceId: string,
    keys: { personId?: string | null; companyId?: string | null },
  ): Promise<Result<CrmCustomerRow | null>> {
    const or: Prisma.CrmCustomerWhereInput[] = []
    if (keys.personId) or.push({ personId: keys.personId })
    if (keys.companyId) or.push({ companyId: keys.companyId })
    if (or.length === 0) return ok(null)
    try {
      const row = await prisma.crmCustomer.findFirst({
        where: { workspaceId, OR: or },
        include: customerInclude,
        orderBy: { createdAt: 'asc' },
      })
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to look up the CRM customer', error))
    }
  },

  /** The customer that came out of a lead, with its lead reference. */
  async findBySourceLead(
    workspaceId: string,
    leadId: string,
  ): Promise<Result<{ id: string; status: CrmCustomerStatus } | null>> {
    try {
      const row = await prisma.crmCustomer.findFirst({
        where: { workspaceId, sourceLeadId: leadId },
        select: { id: true, status: true },
      })
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to find the customer of a lead', error))
    }
  },

  async create(data: {
    workspaceId: string
    personId?: string | null
    companyId?: string | null
    sourceLeadId?: string | null
    accountOwnerId?: string | null
    customerSince?: Date
    createdById?: string | null
  }): Promise<Result<CrmCustomerRow>> {
    try {
      const row = await prisma.crmCustomer.create({
        data,
        include: customerInclude,
      })
      return ok(row)
    } catch (error) {
      if (isUniqueViolation(error)) return err(crmCustomerConflict())
      return err(dbError('Failed to create CRM customer', error))
    }
  },

  async update(
    id: string,
    data: Prisma.CrmCustomerUncheckedUpdateInput,
  ): Promise<Result<CrmCustomerRow>> {
    try {
      const row = await prisma.crmCustomer.update({
        where: { id },
        data,
        include: customerInclude,
      })
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to update CRM customer', error))
    }
  },

  async remove(id: string): Promise<Result<void>> {
    try {
      await prisma.crmCustomer.delete({ where: { id } })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to delete CRM customer', error))
    }
  },

  async setStatus(
    id: string,
    data: {
      status: CrmCustomerStatus
      statusReason: string | null
      statusAuto: boolean
    },
  ): Promise<Result<CrmCustomerRow>> {
    return CrmCustomerRecordRepository.update(id, {
      ...data,
      statusChangedAt: new Date(),
    })
  },

  async touch(id: string): Promise<Result<void>> {
    try {
      await prisma.crmCustomer.update({
        where: { id },
        data: { lastActivityAt: new Date() },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to touch CRM customer', error))
    }
  },

  // --- contracts ---

  async findContract(
    id: string,
    customerId: string,
    workspaceId: string,
  ): Promise<Result<CrmCustomerContractRow>> {
    try {
      const row = await prisma.crmCustomerContract.findFirst({
        where: { id, customerId, workspaceId },
      })
      if (!row) return err(crmCustomerContractNotFound())
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to find CRM customer contract', error))
    }
  },

  async listContracts(
    customerId: string,
    workspaceId: string,
  ): Promise<Result<CrmCustomerContractRow[]>> {
    try {
      const rows = await prisma.crmCustomerContract.findMany({
        where: { customerId, workspaceId },
        orderBy: { createdAt: 'asc' },
      })
      return ok(rows)
    } catch (error) {
      return err(dbError('Failed to list CRM customer contracts', error))
    }
  },

  async createContract(data: {
    workspaceId: string
    customerId: string
    productId?: string | null
    lineItemId?: string | null
    opportunityId?: string | null
    name: string
    value: number
    billingType: CrmBillingType
    startDate: Date
    endDate?: Date | null
    renewalDate?: Date | null
    status?: CrmCustomerContractStatus
    autoRenew?: boolean
  }): Promise<Result<CrmCustomerContractRow>> {
    try {
      return ok(await prisma.crmCustomerContract.create({ data }))
    } catch (error) {
      return err(dbError('Failed to create CRM customer contract', error))
    }
  },

  /** Idempotent: a line item already turned into a contract is skipped. */
  async createContractsFromLineItems(
    rows: {
      workspaceId: string
      customerId: string
      opportunityId: string
      lineItemId: string
      productId: string | null
      name: string
      value: number
      billingType: CrmBillingType
      startDate: Date
      endDate: Date | null
      renewalDate: Date | null
      autoRenew: boolean
    }[],
  ): Promise<Result<number>> {
    if (rows.length === 0) return ok(0)
    try {
      const created = await prisma.crmCustomerContract.createMany({
        data: rows,
        skipDuplicates: true,
      })
      return ok(created.count)
    } catch (error) {
      return err(dbError('Failed to create the contracts of a deal', error))
    }
  },

  async updateContract(
    id: string,
    data: Prisma.CrmCustomerContractUncheckedUpdateInput,
  ): Promise<Result<CrmCustomerContractRow>> {
    try {
      return ok(
        await prisma.crmCustomerContract.update({ where: { id }, data }),
      )
    } catch (error) {
      return err(dbError('Failed to update CRM customer contract', error))
    }
  },

  async removeContract(id: string): Promise<Result<void>> {
    try {
      await prisma.crmCustomerContract.delete({ where: { id } })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to delete CRM customer contract', error))
    }
  },

  // --- source records ---

  /** Line items of a deal of this workspace (empty when it is not found). */
  async listOpportunityLineItems(
    workspaceId: string,
    opportunityId: string,
  ): Promise<
    Result<{
      wonAt: Date | null
      items: {
        id: string
        productId: string | null
        name: string
        total: number
        billingType: CrmBillingType
      }[]
    } | null>
  > {
    try {
      const opportunity = await prisma.crmOpportunity.findFirst({
        where: { id: opportunityId, workspaceId, deletedAt: null },
        select: {
          wonAt: true,
          lineItems: { orderBy: { position: 'asc' } },
        },
      })
      if (!opportunity) return ok(null)
      return ok({
        wonAt: opportunity.wonAt,
        items: opportunity.lineItems.map((item) => ({
          id: item.id,
          productId: item.productId,
          name: item.name,
          total: Number(item.total),
          billingType: item.billingType,
        })),
      })
    } catch (error) {
      return err(dbError('Failed to read the line items of a deal', error))
    }
  },

  // --- worker: inactivity ---

  async listForInactivityScan(workspaceId: string): Promise<
    Result<
      {
        id: string
        status: CrmCustomerStatus
        statusAuto: boolean
        personId: string | null
        companyId: string | null
        lastActivityAt: Date
        contracts: {
          name: string
          value: number
          billingType: CrmBillingType
          status: CrmCustomerContractStatus
          endDate: Date | null
          renewalDate: Date | null
        }[]
      }[]
    >
  > {
    try {
      const rows = await prisma.crmCustomer.findMany({
        where: { workspaceId },
        select: {
          id: true,
          status: true,
          statusAuto: true,
          personId: true,
          companyId: true,
          lastActivityAt: true,
          contracts: {
            select: {
              name: true,
              value: true,
              billingType: true,
              status: true,
              endDate: true,
              renewalDate: true,
            },
          },
        },
      })
      return ok(
        rows.map((row) => ({
          ...row,
          contracts: row.contracts.map((c) => ({
            ...c,
            value: Number(c.value),
          })),
        })),
      )
    } catch (error) {
      return err(dbError('Failed to list customers for the scan', error))
    }
  },

  /**
   * Latest note, task, e-mail or won deal on each person and company, as
   * `id -> date`. One grouped query per source, never one per customer.
   */
  async latestActivity(
    workspaceId: string,
    keys: { personIds: string[]; companyIds: string[] },
  ): Promise<
    Result<{ byPerson: Map<string, Date>; byCompany: Map<string, Date> }>
  > {
    const byPerson = new Map<string, Date>()
    const byCompany = new Map<string, Date>()
    const bump = (
      map: Map<string, Date>,
      id: string | null,
      at?: Date | null,
    ) => {
      if (!id || !at) return
      const current = map.get(id)
      if (!current || current < at) map.set(id, at)
    }
    try {
      const { personIds, companyIds } = keys
      const [
        notesByPerson,
        notesByCompany,
        tasksByPerson,
        tasksByCompany,
        emailsByPerson,
        wonByCompany,
        wonByContact,
      ] = await Promise.all([
        prisma.crmNote.groupBy({
          by: ['personId'],
          where: { workspaceId, personId: { in: personIds } },
          _max: { createdAt: true },
        }),
        prisma.crmNote.groupBy({
          by: ['companyId'],
          where: { workspaceId, companyId: { in: companyIds } },
          _max: { createdAt: true },
        }),
        prisma.crmTask.groupBy({
          by: ['personId'],
          where: { workspaceId, personId: { in: personIds } },
          _max: { createdAt: true },
        }),
        prisma.crmTask.groupBy({
          by: ['companyId'],
          where: { workspaceId, companyId: { in: companyIds } },
          _max: { createdAt: true },
        }),
        prisma.crmEmailMessage.groupBy({
          by: ['personId'],
          where: { workspaceId, personId: { in: personIds } },
          _max: { createdAt: true },
        }),
        prisma.crmOpportunity.groupBy({
          by: ['companyId'],
          where: {
            workspaceId,
            deletedAt: null,
            wonAt: { not: null },
            companyId: { in: companyIds },
          },
          _max: { wonAt: true },
        }),
        prisma.crmOpportunity.groupBy({
          by: ['pointOfContactId'],
          where: {
            workspaceId,
            deletedAt: null,
            wonAt: { not: null },
            pointOfContactId: { in: personIds },
          },
          _max: { wonAt: true },
        }),
      ])
      for (const row of notesByPerson)
        bump(byPerson, row.personId, row._max.createdAt)
      for (const row of notesByCompany)
        bump(byCompany, row.companyId, row._max.createdAt)
      for (const row of tasksByPerson)
        bump(byPerson, row.personId, row._max.createdAt)
      for (const row of tasksByCompany)
        bump(byCompany, row.companyId, row._max.createdAt)
      for (const row of emailsByPerson)
        bump(byPerson, row.personId, row._max.createdAt)
      for (const row of wonByCompany)
        bump(byCompany, row.companyId, row._max.wonAt)
      for (const row of wonByContact)
        bump(byPerson, row.pointOfContactId, row._max.wonAt)
      return ok({ byPerson, byCompany })
    } catch (error) {
      return err(dbError('Failed to read the latest customer activity', error))
    }
  },
}
