import {
  type CrmCustomerEnrollmentSource,
  type CrmCustomerStatus,
  Prisma,
} from '@prisma/client'
import type {
  CustomerAudienceRecord,
  CustomerContractRecord,
} from '@/src/lib/crm-campaign/customer-audience'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import type { CrmCampaignCustomerFilters } from '@/src/schemas/crm-customer-campaign.schema'
import type { CampaignRecipientInput } from './crm-campaign.repository'
import { dbError } from './db-error'

const AUDIENCE_LIMIT = 50_000
const COMPANY_PEOPLE_LIMIT = 5
const RECOVERY_LIMIT = 5_000
const SAO_PAULO_OFFSET = '-03:00'

const contactSelect = {
  id: true,
  name: true,
  emails: true,
  phones: true,
  deletedAt: true,
} satisfies Prisma.CrmPersonSelect

const audienceSelect = {
  id: true,
  status: true,
  customerSince: true,
  lastActivityAt: true,
  accountOwnerId: true,
  sourceLeadId: true,
  person: { select: contactSelect },
  company: {
    select: {
      id: true,
      name: true,
      emails: true,
      phones: true,
      deletedAt: true,
      people: {
        where: { deletedAt: null },
        select: contactSelect,
        orderBy: { createdAt: 'asc' },
        take: COMPANY_PEOPLE_LIMIT,
      },
    },
  },
  contracts: {
    select: {
      productId: true,
      name: true,
      status: true,
      endDate: true,
      renewalDate: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.CrmCustomerSelect

type AudienceRow = Prisma.CrmCustomerGetPayload<{
  select: typeof audienceSelect
}>

function toRecord(row: AudienceRow): CustomerAudienceRecord {
  const person = row.person && !row.person.deletedAt ? row.person : null
  const company = row.company && !row.company.deletedAt ? row.company : null
  return {
    id: row.id,
    status: row.status,
    customerSince: row.customerSince,
    lastActivityAt: row.lastActivityAt,
    accountOwnerId: row.accountOwnerId,
    sourceLeadId: row.sourceLeadId,
    person: person
      ? {
          id: person.id,
          name: person.name,
          emails: person.emails,
          phones: person.phones,
        }
      : null,
    company: company
      ? {
          id: company.id,
          name: company.name,
          emails: company.emails,
          phones: company.phones,
          people: company.people.map((member) => ({
            id: member.id,
            name: member.name,
            emails: member.emails,
            phones: member.phones,
          })),
        }
      : null,
    contracts: row.contracts,
  }
}

/** Coarse part of the filters, answered by the database. */
function coarseWhere(
  workspaceId: string,
  filters: CrmCampaignCustomerFilters,
): Prisma.CrmCustomerWhereInput {
  return {
    workspaceId,
    ...(filters.statuses.length > 0
      ? { status: { in: filters.statuses } }
      : {}),
    ...(filters.accountOwnerIds.length > 0
      ? { accountOwnerId: { in: filters.accountOwnerIds } }
      : {}),
    ...(filters.productIds.length > 0
      ? { contracts: { some: { productId: { in: filters.productIds } } } }
      : {}),
    ...(filters.customerSinceFrom || filters.customerSinceTo
      ? {
          customerSince: {
            ...(filters.customerSinceFrom
              ? {
                  gte: new Date(
                    `${filters.customerSinceFrom}T00:00:00${SAO_PAULO_OFFSET}`,
                  ),
                }
              : {}),
            ...(filters.customerSinceTo
              ? {
                  lte: new Date(
                    `${filters.customerSinceTo}T23:59:59.999${SAO_PAULO_OFFSET}`,
                  ),
                }
              : {}),
          },
        }
      : {}),
  }
}

export interface EnrollmentRecord {
  id: string
  customerId: string
  source: CrmCustomerEnrollmentSource
  customerStatus: CrmCustomerStatus
  enrolledAt: Date
}

export interface RecoveryCustomerRecord {
  id: string
  name: string
  status: CrmCustomerStatus
  statusChangedAt: Date
  personId: string | null
  companyId: string | null
  sourceLeadId: string | null
  leadPersonIds: string[]
}

export interface WonDealRecord {
  wonAt: Date
  companyId: string | null
  leadId: string | null
  convertedPersonId: string | null
}

export const CrmCustomerCampaignRepository = {
  /** Customers that may match the filters (the pure rules finish the job). */
  async listAudienceRecords(
    workspaceId: string,
    filters: CrmCampaignCustomerFilters,
  ): Promise<Result<CustomerAudienceRecord[]>> {
    try {
      const rows = await prisma.crmCustomer.findMany({
        where: coarseWhere(workspaceId, filters),
        select: audienceSelect,
        orderBy: { customerSince: 'asc' },
        take: AUDIENCE_LIMIT,
      })
      return ok(rows.map(toRecord))
    } catch (error) {
      return err(dbError('Failed to list customers for a campaign', error))
    }
  },

  async findAudienceRecord(
    workspaceId: string,
    customerId: string,
  ): Promise<Result<CustomerAudienceRecord | null>> {
    try {
      const row = await prisma.crmCustomer.findFirst({
        where: { id: customerId, workspaceId },
        select: audienceSelect,
      })
      return ok(row ? toRecord(row) : null)
    } catch (error) {
      return err(dbError('Failed to find the customer for a campaign', error))
    }
  },

  async listContracts(
    workspaceId: string,
    customerId: string,
  ): Promise<Result<CustomerContractRecord[]>> {
    try {
      const contracts = await prisma.crmCustomerContract.findMany({
        where: { workspaceId, customerId },
        select: {
          productId: true,
          name: true,
          status: true,
          endDate: true,
          renewalDate: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'asc' },
      })
      return ok(contracts)
    } catch (error) {
      return err(dbError('Failed to list customer contracts', error))
    }
  },

  async statusByIds(
    workspaceId: string,
    customerIds: string[],
  ): Promise<Result<Map<string, CrmCustomerStatus>>> {
    if (customerIds.length === 0) return ok(new Map())
    try {
      const rows = await prisma.crmCustomer.findMany({
        where: { workspaceId, id: { in: customerIds } },
        select: { id: true, status: true },
      })
      return ok(new Map(rows.map((row) => [row.id, row.status])))
    } catch (error) {
      return err(dbError('Failed to read customer statuses', error))
    }
  },

  async productsExist(
    workspaceId: string,
    productIds: string[],
  ): Promise<Result<boolean>> {
    if (productIds.length === 0) return ok(true)
    try {
      const unique = [...new Set(productIds)]
      const count = await prisma.crmProduct.count({
        where: { workspaceId, deletedAt: null, id: { in: unique } },
      })
      return ok(count === unique.length)
    } catch (error) {
      return err(dbError('Failed to check customer campaign products', error))
    }
  },

  /** Enrollments of a launch snapshot; customers already in are left alone. */
  async createEnrollments(
    workspaceId: string,
    campaignId: string,
    source: CrmCustomerEnrollmentSource,
    rows: { customerId: string; customerStatus: CrmCustomerStatus }[],
    enrolledAt: Date,
  ): Promise<Result<number>> {
    if (rows.length === 0) return ok(0)
    try {
      const created = await prisma.crmCustomerCampaignEnrollment.createMany({
        data: rows.map((row) => ({
          workspaceId,
          campaignId,
          source,
          enrolledAt,
          ...row,
        })),
        skipDuplicates: true,
      })
      return ok(created.count)
    } catch (error) {
      return err(dbError('Failed to record customer enrollments', error))
    }
  },

  /**
   * Win-back enrollment: the enrollment and the recipient go in together, so a
   * customer is never half-enrolled. `false` = the customer was already in
   * (the unique key answers, which makes the trigger idempotent).
   */
  async enrollWithRecipient(input: {
    workspaceId: string
    campaignId: string
    customerId: string
    customerStatus: CrmCustomerStatus
    recipient: CampaignRecipientInput
    enrolledAt: Date
  }): Promise<Result<boolean>> {
    try {
      await prisma.$transaction([
        prisma.crmCustomerCampaignEnrollment.create({
          data: {
            workspaceId: input.workspaceId,
            campaignId: input.campaignId,
            customerId: input.customerId,
            source: 'WINBACK',
            customerStatus: input.customerStatus,
            enrolledAt: input.enrolledAt,
          },
        }),
        prisma.crmCampaignRecipient.create({
          data: {
            ...input.recipient,
            customerId: input.customerId,
            campaignId: input.campaignId,
            workspaceId: input.workspaceId,
          },
        }),
      ])
      return ok(true)
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return ok(false)
      }
      return err(
        dbError('Failed to enroll the customer in the campaign', error),
      )
    }
  },

  async listEnrollments(
    campaignId: string,
  ): Promise<Result<EnrollmentRecord[]>> {
    try {
      const rows = await prisma.crmCustomerCampaignEnrollment.findMany({
        where: { campaignId },
        select: {
          id: true,
          customerId: true,
          source: true,
          customerStatus: true,
          enrolledAt: true,
        },
        orderBy: { enrolledAt: 'asc' },
        take: RECOVERY_LIMIT,
      })
      return ok(rows)
    } catch (error) {
      return err(dbError('Failed to list customer enrollments', error))
    }
  },

  async recoveryCustomers(
    workspaceId: string,
    customerIds: string[],
  ): Promise<Result<RecoveryCustomerRecord[]>> {
    if (customerIds.length === 0) return ok([])
    try {
      const rows = await prisma.crmCustomer.findMany({
        where: { workspaceId, id: { in: customerIds } },
        select: {
          id: true,
          status: true,
          statusChangedAt: true,
          personId: true,
          companyId: true,
          sourceLeadId: true,
          person: { select: { name: true } },
          company: { select: { name: true } },
          sourceLead: { select: { convertedPersonId: true } },
        },
      })
      return ok(
        rows.map((row) => ({
          id: row.id,
          name: row.person?.name ?? row.company?.name ?? 'Cliente',
          status: row.status,
          statusChangedAt: row.statusChangedAt,
          personId: row.personId,
          companyId: row.companyId,
          sourceLeadId: row.sourceLeadId,
          leadPersonIds: row.sourceLead?.convertedPersonId
            ? [row.sourceLead.convertedPersonId]
            : [],
        })),
      )
    } catch (error) {
      return err(dbError('Failed to read customers for the recovery', error))
    }
  },

  /** Deals won after `since` for any of the customers' companies or leads. */
  async wonDealsSince(
    workspaceId: string,
    since: Date,
    scope: { companyIds: string[]; leadIds: string[] },
  ): Promise<Result<WonDealRecord[]>> {
    const or: Prisma.CrmOpportunityWhereInput[] = [
      ...(scope.companyIds.length > 0
        ? [{ companyId: { in: scope.companyIds } }]
        : []),
      ...(scope.leadIds.length > 0 ? [{ leadId: { in: scope.leadIds } }] : []),
    ]
    if (or.length === 0) return ok([])
    try {
      const deals = await prisma.crmOpportunity.findMany({
        where: {
          workspaceId,
          deletedAt: null,
          wonAt: { gt: since },
          OR: or,
        },
        select: {
          wonAt: true,
          companyId: true,
          leadId: true,
          lead: { select: { convertedPersonId: true } },
        },
        take: RECOVERY_LIMIT,
      })
      return ok(
        deals.flatMap((deal) =>
          deal.wonAt
            ? [
                {
                  wonAt: deal.wonAt,
                  companyId: deal.companyId,
                  leadId: deal.leadId,
                  convertedPersonId: deal.lead?.convertedPersonId ?? null,
                },
              ]
            : [],
        ),
      )
    } catch (error) {
      return err(dbError('Failed to read won deals for the recovery', error))
    }
  },

  /** A connected Z-API connection of the workspace (preset WhatsApp text). */
  async findZapiConnectionId(
    workspaceId: string,
  ): Promise<Result<string | null>> {
    try {
      const connection = await prisma.whatsAppConnection.findFirst({
        where: {
          workspaceId,
          module: 'COMMUNICATION',
          status: 'CONNECTED',
          provider: 'ZAPI',
        },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      })
      return ok(connection?.id ?? null)
    } catch (error) {
      return err(dbError('Failed to find a Z-API connection', error))
    }
  },

  /** A RELATIONSHIP campaign of the workspace (win-back target). */
  async findRelationshipCampaign(
    workspaceId: string,
    campaignId: string,
  ): Promise<Result<{ id: string } | null>> {
    try {
      const campaign = await prisma.crmCampaign.findFirst({
        where: {
          id: campaignId,
          workspaceId,
          deletedAt: null,
          purpose: 'RELATIONSHIP',
        },
        select: { id: true },
      })
      return ok(campaign)
    } catch (error) {
      return err(dbError('Failed to find the win-back campaign', error))
    }
  },
}
