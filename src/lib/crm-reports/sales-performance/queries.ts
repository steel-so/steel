import type {
  CrmLeadContactChannel,
  CrmLeadStage,
  Prisma,
  PrismaClient,
} from '@prisma/client'
import { whatsappCandidates } from '@/src/lib/servicedesk/document'
import type { ReportFilters } from '../types'
import type {
  ClosedLead,
  CohortLead,
  SaleRow,
  SalesPerformanceInput,
  UserActivity,
} from './build'
import type { FunnelEvent } from './funnel'
import { computeReplies, type ThreadMessage } from './replies'
import { monthlyEquivalent } from './revenue'
import { round, secondsBetween } from './stats'

/** The slice of Prisma these queries use (easy to fake in tests). */
export type SalesReportDb = Pick<
  PrismaClient,
  | 'crmLead'
  | 'crmLeadContactAttempt'
  | 'crmLeadMeeting'
  | 'crmLeadStageEvent'
  | 'crmProposal'
  | 'crmOpportunity'
  | 'crmCustomerContract'
  | 'crmCampaignRecipient'
  | 'crmCampaignConversion'
  | 'crmEmailMessage'
  | 'document'
  | 'whatsAppContact'
  | 'whatsAppConversation'
  | 'whatsAppMessage'
>

export const LEAD_CAP = 10_000
export const EVENT_CAP = 100_000
export const MESSAGE_CAP = 100_000
export const SALE_CAP = 10_000
export const CONTRACT_CAP = 20_000
const CHUNK = 2_000

export interface SalesQueryParams {
  workspaceId: string
  filters: ReportFilters
  /** Users whose numbers are in view; null = everyone. */
  userIds: string[] | null
  now: Date
}

export type SalesDataset = Pick<
  SalesPerformanceInput,
  | 'cohort'
  | 'stageEvents'
  | 'closed'
  | 'activity'
  | 'sales'
  | 'replies'
  | 'contractMonthly'
> & {
  /** Names of the datasets that hit a row cap and may be incomplete. */
  truncated: string[]
}

const toNumber = (value: { toString(): string } | number | null | undefined) =>
  value == null ? 0 : Number(value)

async function inChunks<T, R>(
  items: readonly T[],
  fn: (chunk: T[]) => Promise<R[]>,
): Promise<R[]> {
  const results: R[] = []
  for (let index = 0; index < items.length; index += CHUNK) {
    results.push(...(await fn(items.slice(index, index + CHUNK))))
  }
  return results
}

export const hasLeadFilters = (filters: ReportFilters): boolean =>
  !!(
    filters.origins?.length ||
    filters.segments?.length ||
    filters.states?.length ||
    filters.temperatures?.length ||
    filters.stages?.length ||
    filters.productIds?.length ||
    filters.campaignIds?.length
  )

/** Lead-level filters; `campaignLeadIds` is the lead set of the campaign filter. */
export function leadFilterWhere(
  filters: ReportFilters,
  campaignLeadIds: string[] | null,
): Prisma.CrmLeadWhereInput {
  const where: Prisma.CrmLeadWhereInput = {}
  if (filters.origins?.length) where.source = { in: filters.origins }
  if (filters.segments?.length) where.segment = { in: filters.segments }
  if (filters.states?.length) where.state = { in: filters.states }
  if (filters.temperatures?.length) {
    where.temperature = { in: filters.temperatures }
  }
  if (filters.stages?.length) {
    where.stage = { in: filters.stages as CrmLeadStage[] }
  }
  if (filters.productIds?.length) {
    where.interestProducts = {
      some: { productId: { in: filters.productIds } },
    }
  }
  if (campaignLeadIds) where.id = { in: campaignLeadIds }
  return where
}

async function campaignLeadIdsOf(
  db: SalesReportDb,
  workspaceId: string,
  campaignIds: string[],
): Promise<string[]> {
  const [recipients, conversions] = await Promise.all([
    db.crmCampaignRecipient.findMany({
      where: {
        workspaceId,
        campaignId: { in: campaignIds },
        leadId: { not: null },
      },
      select: { leadId: true },
      distinct: ['leadId'],
      take: LEAD_CAP,
    }),
    db.crmCampaignConversion.findMany({
      where: {
        campaign: { workspaceId },
        campaignId: { in: campaignIds },
        leadId: { not: null },
      },
      select: { leadId: true },
      distinct: ['leadId'],
      take: LEAD_CAP,
    }),
  ])
  const ids = new Set<string>()
  for (const row of [...recipients, ...conversions]) {
    if (row.leadId) ids.add(row.leadId)
  }
  return [...ids]
}

function channelWhere(filters: ReportFilters) {
  return filters.channels?.length
    ? { channel: { in: filters.channels as CrmLeadContactChannel[] } }
    : {}
}

async function loadCohort(
  db: SalesReportDb,
  params: SalesQueryParams,
  leadBase: Prisma.CrmLeadWhereInput,
  truncated: string[],
): Promise<{ cohort: CohortLead[]; stageEvents: FunnelEvent[] }> {
  const { workspaceId, filters } = params
  const leads = await db.crmLead.findMany({
    where: { ...leadBase, createdAt: { gte: filters.from, lt: filters.to } },
    select: { id: true, stage: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: LEAD_CAP,
  })
  if (leads.length === LEAD_CAP) truncated.push('leads')
  if (leads.length === 0) return { cohort: [], stageEvents: [] }
  const ids = leads.map((lead) => lead.id)

  const [contacts, documents, proposals, events] = await Promise.all([
    db.crmLeadContactAttempt.groupBy({
      by: ['leadId'],
      where: { workspaceId, leadId: { in: ids }, ...channelWhere(filters) },
      _min: { occurredAt: true },
    }),
    db.document.groupBy({
      by: ['leadId'],
      where: {
        workspaceId,
        leadId: { in: ids },
        kind: 'PROPOSAL',
        isTemplate: false,
        deletedAt: null,
        sentAt: { not: null },
      },
      _min: { sentAt: true },
    }),
    db.crmProposal.groupBy({
      by: ['leadId'],
      where: {
        workspaceId,
        leadId: { in: ids },
        deletedAt: null,
        sentAt: { not: null },
      },
      _min: { sentAt: true },
    }),
    db.crmLeadStageEvent.findMany({
      where: { workspaceId, leadId: { in: ids }, revertedAt: null },
      select: { leadId: true, fromStage: true, toStage: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
      take: EVENT_CAP,
    }),
  ])
  if (events.length === EVENT_CAP) truncated.push('stageEvents')

  const firstContact = new Map(
    contacts.map((row) => [row.leadId, row._min.occurredAt]),
  )
  const firstProposal = new Map<string, Date>()
  for (const row of [...documents, ...proposals]) {
    const sentAt = row._min.sentAt
    if (!row.leadId || !sentAt) continue
    const current = firstProposal.get(row.leadId)
    if (!current || sentAt < current) firstProposal.set(row.leadId, sentAt)
  }

  return {
    cohort: leads.map((lead) => ({
      id: lead.id,
      stage: lead.stage,
      createdAt: lead.createdAt,
      firstContactAt: firstContact.get(lead.id) ?? null,
      firstProposalAt: firstProposal.get(lead.id) ?? null,
    })),
    stageEvents: events,
  }
}

async function loadClosedAndLeadSales(
  db: SalesReportDb,
  params: SalesQueryParams,
  leadBase: Prisma.CrmLeadWhereInput,
  truncated: string[],
): Promise<{ closed: ClosedLead[]; sales: SaleRow[] }> {
  const { filters } = params
  const leads = await db.crmLead.findMany({
    where: {
      ...leadBase,
      closeResult: { in: ['WON', 'LOST'] },
      closedAt: { gte: filters.from, lt: filters.to },
    },
    select: {
      id: true,
      ownerId: true,
      createdAt: true,
      closedAt: true,
      closeResult: true,
      closedAmount: true,
      billingType: true,
    },
    orderBy: { closedAt: 'desc' },
    take: LEAD_CAP,
  })
  if (leads.length === LEAD_CAP) truncated.push('closedLeads')

  const closed: ClosedLead[] = []
  const sales: SaleRow[] = []
  for (const lead of leads) {
    if (!lead.closedAt || !lead.closeResult) continue
    closed.push({
      id: lead.id,
      createdAt: lead.createdAt,
      closedAt: lead.closedAt,
      result: lead.closeResult,
    })
    if (lead.closeResult !== 'WON') continue
    const amount = toNumber(lead.closedAmount)
    sales.push({
      ownerId: lead.ownerId,
      amount,
      monthlyRecurring: monthlyEquivalent(lead.billingType, amount),
      at: lead.closedAt,
    })
  }
  return { closed, sales }
}

/** Won opportunities; a deal that came from an already-won lead is that lead's sale. */
async function loadOpportunitySales(
  db: SalesReportDb,
  params: SalesQueryParams,
  leadFilter: Prisma.CrmLeadWhereInput,
  truncated: string[],
): Promise<SaleRow[]> {
  const { workspaceId, filters, userIds } = params
  const productIds = filters.productIds
  const rows = await db.crmOpportunity.findMany({
    where: {
      workspaceId,
      deletedAt: null,
      wonAt: { gte: filters.from, lt: filters.to },
      ...(userIds ? { ownerId: { in: userIds } } : {}),
      ...(hasLeadFilters(filters)
        ? { lead: { workspaceId, deletedAt: null, ...leadFilter } }
        : {}),
      ...(productIds?.length
        ? {
            OR: [
              { productId: { in: productIds } },
              { lineItems: { some: { productId: { in: productIds } } } },
            ],
          }
        : {}),
    },
    select: {
      ownerId: true,
      amount: true,
      wonAt: true,
      lead: { select: { closeResult: true } },
      lineItems: { select: { total: true, billingType: true } },
    },
    orderBy: { wonAt: 'desc' },
    take: SALE_CAP,
  })
  if (rows.length === SALE_CAP) truncated.push('opportunities')

  return rows.flatMap((row) => {
    if (!row.wonAt || row.lead?.closeResult === 'WON') return []
    const itemsTotal = row.lineItems.reduce(
      (sum, item) => sum + toNumber(item.total),
      0,
    )
    return [
      {
        ownerId: row.ownerId,
        amount: row.amount == null ? itemsTotal : toNumber(row.amount),
        monthlyRecurring: round(
          row.lineItems.reduce(
            (sum, item) =>
              sum + monthlyEquivalent(item.billingType, toNumber(item.total)),
            0,
          ),
        ),
        at: row.wonAt,
      },
    ]
  })
}

async function loadActivity(
  db: SalesReportDb,
  params: SalesQueryParams,
  leadFilter: Prisma.CrmLeadWhereInput,
): Promise<UserActivity[]> {
  const { workspaceId, filters, userIds, now } = params
  const lead = { workspaceId, deletedAt: null, ...leadFilter }
  const meetingsEnd = filters.to < now ? filters.to : now

  const [attempts, meetings, documents, legacy] = await Promise.all([
    db.crmLeadContactAttempt.groupBy({
      by: ['createdById', 'leadId'],
      where: {
        workspaceId,
        occurredAt: { gte: filters.from, lt: filters.to },
        ...(userIds ? { createdById: { in: userIds } } : {}),
        ...channelWhere(filters),
        lead,
      },
      _count: { _all: true },
    }),
    db.crmLeadMeeting.groupBy({
      by: ['createdById', 'leadId'],
      where: {
        workspaceId,
        scheduledAt: { gte: filters.from, lt: meetingsEnd },
        ...(userIds ? { createdById: { in: userIds } } : {}),
        lead,
      },
      _count: { _all: true },
    }),
    db.document.groupBy({
      by: ['ownerId', 'leadId'],
      where: {
        workspaceId,
        kind: 'PROPOSAL',
        isTemplate: false,
        deletedAt: null,
        sentAt: { gte: filters.from, lt: filters.to },
        ...(userIds ? { ownerId: { in: userIds } } : {}),
        ...(hasLeadFilters(filters) ? { lead } : {}),
      },
      _count: { _all: true },
    }),
    db.crmProposal.findMany({
      where: {
        workspaceId,
        deletedAt: null,
        sentAt: { gte: filters.from, lt: filters.to },
        ...(userIds ? { responsibleId: { in: userIds } } : {}),
        ...(hasLeadFilters(filters) ? { lead } : {}),
      },
      select: { id: true, responsibleId: true, leadId: true },
      take: SALE_CAP,
    }),
  ])

  const migrated = legacy.length
    ? await db.document.findMany({
        where: {
          workspaceId,
          legacyProposalId: { in: legacy.map((row) => row.id) },
        },
        select: { legacyProposalId: true },
      })
    : []
  const migratedIds = new Set(migrated.map((row) => row.legacyProposalId))

  const byUser = new Map<string, UserActivity & { worked: Set<string> }>()
  const entry = (userId: string) => {
    let current = byUser.get(userId)
    if (!current) {
      current = {
        userId,
        contacts: 0,
        meetings: 0,
        proposals: 0,
        workedLeadIds: [],
        worked: new Set(),
      }
      byUser.set(userId, current)
    }
    return current
  }

  for (const row of attempts) {
    const current = entry(row.createdById)
    current.contacts += row._count._all
    current.worked.add(row.leadId)
  }
  for (const row of meetings) {
    const current = entry(row.createdById)
    current.meetings += row._count._all
    current.worked.add(row.leadId)
  }
  for (const row of documents) {
    const current = entry(row.ownerId)
    current.proposals += row._count._all
    if (row.leadId) current.worked.add(row.leadId)
  }
  for (const row of legacy) {
    if (migratedIds.has(row.id)) continue
    const current = entry(row.responsibleId)
    current.proposals += 1
    if (row.leadId) current.worked.add(row.leadId)
  }

  return [...byUser.values()].map(({ worked, ...rest }) => ({
    ...rest,
    workedLeadIds: [...worked],
  }))
}

async function loadContractMonthly(
  db: SalesReportDb,
  params: SalesQueryParams,
  truncated: string[],
): Promise<number[]> {
  const { workspaceId, filters, userIds } = params
  const contracts = await db.crmCustomerContract.findMany({
    where: {
      workspaceId,
      status: 'ACTIVE',
      billingType: { in: ['MONTHLY', 'YEARLY'] },
      ...(filters.productIds?.length
        ? { productId: { in: filters.productIds } }
        : {}),
      customer: {
        status: {
          in: filters.customerStatus?.length
            ? filters.customerStatus
            : ['ACTIVE'],
        },
        ...(userIds ? { accountOwnerId: { in: userIds } } : {}),
      },
    },
    select: { value: true, billingType: true },
    take: CONTRACT_CAP,
  })
  if (contracts.length === CONTRACT_CAP) truncated.push('contracts')
  return contracts.map((contract) =>
    monthlyEquivalent(contract.billingType, toNumber(contract.value)),
  )
}

async function loadReplies(
  db: SalesReportDb,
  params: SalesQueryParams,
  leadBase: Prisma.CrmLeadWhereInput,
  truncated: string[],
): Promise<SalesDataset['replies']> {
  const { workspaceId, filters, userIds } = params
  const wantsWhatsapp =
    !filters.channels?.length || filters.channels.includes('WHATSAPP')
  const wantsEmail =
    !filters.channels?.length || filters.channels.includes('EMAIL')
  const replies: SalesDataset['replies'] = {
    leadReplies: [],
    agentReplies: [],
    firstResponses: [],
  }
  if (!wantsWhatsapp && !wantsEmail) return replies

  const leads = await db.crmLead.findMany({
    where: leadBase,
    select: { id: true, phones: true, convertedPersonId: true },
    orderBy: { lastInteractionAt: { sort: 'desc', nulls: 'last' } },
    take: LEAD_CAP,
  })
  if (leads.length === LEAD_CAP) truncated.push('replyLeads')

  const messages: ThreadMessage[] = []

  if (wantsWhatsapp) {
    const waIds = new Set<string>()
    for (const lead of leads) {
      for (const phone of lead.phones) {
        for (const candidate of whatsappCandidates(phone)) waIds.add(candidate)
      }
    }
    const contacts = await inChunks([...waIds], (chunk) =>
      db.whatsAppContact.findMany({
        where: { workspaceId, waId: { in: chunk } },
        select: { id: true },
      }),
    )
    const conversations = await inChunks(
      contacts.map((contact) => contact.id),
      (chunk) =>
        db.whatsAppConversation.findMany({
          where: { workspaceId, deletedAt: null, contactId: { in: chunk } },
          select: {
            id: true,
            assignedUserId: true,
            firstInboundAt: true,
            firstResponseAt: true,
          },
        }),
    )

    for (const conversation of conversations) {
      const { firstInboundAt, firstResponseAt } = conversation
      if (
        firstInboundAt &&
        firstResponseAt &&
        firstInboundAt >= filters.from &&
        firstInboundAt < filters.to &&
        (!userIds ||
          (conversation.assignedUserId &&
            userIds.includes(conversation.assignedUserId)))
      ) {
        replies.firstResponses.push(
          secondsBetween(firstInboundAt, firstResponseAt),
        )
      }
    }

    const rows = await inChunks(
      conversations.map((conversation) => conversation.id),
      (chunk) =>
        db.whatsAppMessage.findMany({
          where: {
            workspaceId,
            conversationId: { in: chunk },
            deletedAt: null,
            createdAt: { gte: filters.from, lt: filters.to },
          },
          select: {
            conversationId: true,
            direction: true,
            createdAt: true,
            senderUserId: true,
            sentByAi: true,
          },
          orderBy: [{ conversationId: 'asc' }, { createdAt: 'asc' }],
          take: MESSAGE_CAP,
        }),
    )
    if (rows.length >= MESSAGE_CAP) truncated.push('messages')
    for (const row of rows) {
      messages.push({
        threadId: `wa:${row.conversationId}`,
        from: row.direction === 'IN' ? 'LEAD' : 'AGENT',
        at: row.createdAt,
        userId: row.senderUserId,
        automated: row.sentByAi,
      })
    }
  }

  if (wantsEmail) {
    const personIds = [
      ...new Set(leads.flatMap((lead) => lead.convertedPersonId ?? [])),
    ]
    const rows = await inChunks(personIds, (chunk) =>
      db.crmEmailMessage.findMany({
        where: {
          workspaceId,
          personId: { in: chunk },
          sentAt: { gte: filters.from, lt: filters.to },
        },
        select: {
          personId: true,
          direction: true,
          sentAt: true,
          createdById: true,
        },
        orderBy: { sentAt: 'asc' },
        take: MESSAGE_CAP,
      }),
    )
    for (const row of rows) {
      messages.push({
        threadId: `mail:${row.personId}`,
        from: row.direction === 'INBOUND' ? 'LEAD' : 'AGENT',
        at: row.sentAt,
        userId: row.direction === 'OUTBOUND' ? row.createdById : null,
      })
    }
  }

  for (const sample of computeReplies(messages)) {
    if (sample.kind === 'LEAD_REPLY') {
      replies.leadReplies.push(sample.seconds)
    } else if (!userIds || (sample.userId && userIds.includes(sample.userId))) {
      replies.agentReplies.push({
        userId: sample.userId,
        seconds: sample.seconds,
      })
    }
  }
  return replies
}

/** Every dataset of the report, loaded with grouped, indexed queries (no per-lead calls). */
export async function loadSalesData(
  db: SalesReportDb,
  params: SalesQueryParams,
): Promise<SalesDataset> {
  const { workspaceId, filters, userIds } = params
  const truncated: string[] = []

  const campaignLeadIds = filters.campaignIds?.length
    ? await campaignLeadIdsOf(db, workspaceId, filters.campaignIds)
    : null
  const leadFilter = leadFilterWhere(filters, campaignLeadIds)
  const leadBase: Prisma.CrmLeadWhereInput = {
    workspaceId,
    deletedAt: null,
    ...(userIds ? { ownerId: { in: userIds } } : {}),
    ...leadFilter,
  }

  const [
    cohort,
    closedAndSales,
    opportunitySales,
    activity,
    contractMonthly,
    replies,
  ] = await Promise.all([
    loadCohort(db, params, leadBase, truncated),
    loadClosedAndLeadSales(db, params, leadBase, truncated),
    loadOpportunitySales(db, params, leadFilter, truncated),
    loadActivity(db, params, leadFilter),
    loadContractMonthly(db, params, truncated),
    loadReplies(db, params, leadBase, truncated),
  ])

  return {
    cohort: cohort.cohort,
    stageEvents: cohort.stageEvents,
    closed: closedAndSales.closed,
    sales: [...closedAndSales.sales, ...opportunitySales],
    activity,
    contractMonthly,
    replies,
    truncated,
  }
}
