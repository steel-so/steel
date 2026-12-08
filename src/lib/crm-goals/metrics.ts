import type { PrismaClient } from '@prisma/client'

export const GOAL_METRIC_KEYS = [
  'LEADS_CAPTURED',
  'LEADS_WORKED',
  'LEADS_QUALIFIED',
  'MEETINGS_DONE',
  'PROPOSALS_SENT',
  'CONTRACTS_SIGNED',
  'CAMPAIGNS_SENT',
  'SALES_WON',
  'SALES_VALUE',
  'MRR',
] as const
export type GoalMetricKey = (typeof GOAL_METRIC_KEYS)[number]

/** The slice of Prisma the metric queries need (easy to fake in tests). */
export type GoalDb = Pick<
  PrismaClient,
  | 'crmLead'
  | 'crmLeadContactAttempt'
  | 'crmLeadMeeting'
  | 'crmLeadProposalPresentation'
  | 'crmLeadQualification'
  | 'crmProposal'
  | 'crmContract'
  | 'crmCampaign'
  | 'crmOpportunity'
  | 'crmOpportunityLineItem'
  | 'document'
>

export interface GoalMetricContext {
  workspaceId: string
  /** Owners to count for; a team goal passes every member. */
  userIds: string[]
  /** Inclusive start. */
  from: Date
  /** Exclusive end. */
  to: Date
  now: Date
}

/** Value per user id; users with nothing are simply absent. */
export type GoalMetricValues = Map<string, number>

export interface GoalMetricDefinition {
  label: string
  description: string
  unit: 'count' | 'money'
  /** Count metrics: the noun, singular and plural, for "faltam 2 propostas". */
  singular: string
  plural: string
  /** Money metrics: what follows the amount ("R$ 500 em vendas"). */
  moneySuffix?: string
  query: (db: GoalDb, ctx: GoalMetricContext) => Promise<GoalMetricValues>
}

function inWindow(ctx: GoalMetricContext) {
  return { gte: ctx.from, lt: ctx.to }
}

function add(values: GoalMetricValues, userId: string | null, amount: number) {
  if (!userId || amount === 0) return
  values.set(userId, (values.get(userId) ?? 0) + amount)
}

function fromGroups<T>(
  rows: T[],
  userOf: (row: T) => string | null,
  amountOf: (row: T) => number,
): GoalMetricValues {
  const values: GoalMetricValues = new Map()
  for (const row of rows) add(values, userOf(row), amountOf(row))
  return values
}

function mergeSum(...maps: GoalMetricValues[]): GoalMetricValues {
  const merged: GoalMetricValues = new Map()
  for (const map of maps) {
    for (const [userId, amount] of map) add(merged, userId, amount)
  }
  return merged
}

/** Distinct leads per user from (user, lead) pairs of several sources. */
function distinctLeads(
  ...sources: { userId: string | null; leadId: string }[][]
): GoalMetricValues {
  const seen = new Map<string, Set<string>>()
  for (const pairs of sources) {
    for (const { userId, leadId } of pairs) {
      if (!userId) continue
      const set = seen.get(userId) ?? new Set<string>()
      set.add(leadId)
      seen.set(userId, set)
    }
  }
  const values: GoalMetricValues = new Map()
  for (const [userId, set] of seen) values.set(userId, set.size)
  return values
}

const toNumber = (value: { toString(): string } | number | null | undefined) =>
  value == null ? 0 : Number(value)

async function leadsCaptured(db: GoalDb, ctx: GoalMetricContext) {
  const rows = await db.crmLead.groupBy({
    by: ['ownerId'],
    where: {
      workspaceId: ctx.workspaceId,
      deletedAt: null,
      ownerId: { in: ctx.userIds },
      createdAt: inWindow(ctx),
    },
    _count: { _all: true },
  })
  return fromGroups(
    rows,
    (row) => row.ownerId,
    (row) => row._count._all,
  )
}

async function attemptPairs(
  db: GoalDb,
  ctx: GoalMetricContext,
  reachedOnly: boolean,
) {
  const rows = await db.crmLeadContactAttempt.groupBy({
    by: ['createdById', 'leadId'],
    where: {
      workspaceId: ctx.workspaceId,
      createdById: { in: ctx.userIds },
      occurredAt: inWindow(ctx),
      ...(reachedOnly ? { outcome: 'REACHED' as const } : {}),
    },
  })
  return rows.map((row) => ({ userId: row.createdById, leadId: row.leadId }))
}

async function qualificationPairs(db: GoalDb, ctx: GoalMetricContext) {
  const rows = await db.crmLeadQualification.findMany({
    where: {
      qualifiedById: { in: ctx.userIds },
      createdAt: inWindow(ctx),
      lead: { workspaceId: ctx.workspaceId, deletedAt: null },
    },
    select: { qualifiedById: true, leadId: true },
  })
  return rows.map((row) => ({ userId: row.qualifiedById, leadId: row.leadId }))
}

async function meetingPairs(db: GoalDb, ctx: GoalMetricContext) {
  const rows = await db.crmLeadMeeting.groupBy({
    by: ['createdById', 'leadId'],
    where: {
      workspaceId: ctx.workspaceId,
      createdById: { in: ctx.userIds },
      scheduledAt: { gte: ctx.from, lt: minDate(ctx.to, ctx.now) },
    },
  })
  return rows.map((row) => ({ userId: row.createdById, leadId: row.leadId }))
}

async function presentationPairs(db: GoalDb, ctx: GoalMetricContext) {
  const rows = await db.crmLeadProposalPresentation.groupBy({
    by: ['createdById', 'leadId'],
    where: {
      createdById: { in: ctx.userIds },
      presentedAt: inWindow(ctx),
      lead: { workspaceId: ctx.workspaceId },
    },
  })
  return rows.map((row) => ({ userId: row.createdById, leadId: row.leadId }))
}

function minDate(a: Date, b: Date): Date {
  return a < b ? a : b
}

async function leadsWorked(db: GoalDb, ctx: GoalMetricContext) {
  const [attempts, qualifications, meetings, presentations] = await Promise.all(
    [
      attemptPairs(db, ctx, false),
      qualificationPairs(db, ctx),
      meetingPairs(db, ctx),
      presentationPairs(db, ctx),
    ],
  )
  return distinctLeads(attempts, qualifications, meetings, presentations)
}

async function leadsQualified(db: GoalDb, ctx: GoalMetricContext) {
  const [reached, qualifications] = await Promise.all([
    attemptPairs(db, ctx, true),
    qualificationPairs(db, ctx),
  ])
  return distinctLeads(reached, qualifications)
}

async function meetingsDone(db: GoalDb, ctx: GoalMetricContext) {
  const rows = await db.crmLeadMeeting.groupBy({
    by: ['createdById'],
    where: {
      workspaceId: ctx.workspaceId,
      createdById: { in: ctx.userIds },
      scheduledAt: { gte: ctx.from, lt: minDate(ctx.to, ctx.now) },
    },
    _count: { _all: true },
  })
  return fromGroups(
    rows,
    (row) => row.createdById,
    (row) => row._count._all,
  )
}

async function proposalsSent(db: GoalDb, ctx: GoalMetricContext) {
  const [documents, legacy] = await Promise.all([
    db.document.groupBy({
      by: ['ownerId'],
      where: {
        workspaceId: ctx.workspaceId,
        kind: 'PROPOSAL',
        isTemplate: false,
        deletedAt: null,
        ownerId: { in: ctx.userIds },
        sentAt: inWindow(ctx),
      },
      _count: { _all: true },
    }),
    db.crmProposal.findMany({
      where: {
        workspaceId: ctx.workspaceId,
        deletedAt: null,
        responsibleId: { in: ctx.userIds },
        sentAt: inWindow(ctx),
      },
      select: { id: true, responsibleId: true },
    }),
  ])

  // A migrated proposal lives on as a Document: count it once.
  const migrated = legacy.length
    ? await db.document.findMany({
        where: {
          workspaceId: ctx.workspaceId,
          legacyProposalId: { in: legacy.map((row) => row.id) },
        },
        select: { legacyProposalId: true },
      })
    : []
  const migratedIds = new Set(migrated.map((row) => row.legacyProposalId))

  return mergeSum(
    fromGroups(
      documents,
      (row) => row.ownerId,
      (row) => row._count._all,
    ),
    fromGroups(
      legacy.filter((row) => !migratedIds.has(row.id)),
      (row) => row.responsibleId,
      () => 1,
    ),
  )
}

/**
 * Contracts started. The customers model is read through this adapter: when
 * `crm_contracts` is not there (or fails), signed proposals stand in.
 */
async function contractsSigned(db: GoalDb, ctx: GoalMetricContext) {
  try {
    const rows = await db.crmContract.groupBy({
      by: ['ownerId'],
      where: {
        workspaceId: ctx.workspaceId,
        deletedAt: null,
        status: { not: 'CANCELED' },
        ownerId: { in: ctx.userIds },
        startDate: inWindow(ctx),
      },
      _count: { _all: true },
    })
    return fromGroups(
      rows,
      (row) => row.ownerId,
      (row) => row._count._all,
    )
  } catch {
    const rows = await db.crmProposal.groupBy({
      by: ['responsibleId'],
      where: {
        workspaceId: ctx.workspaceId,
        deletedAt: null,
        responsibleId: { in: ctx.userIds },
        acceptedAt: inWindow(ctx),
      },
      _count: { _all: true },
    })
    return fromGroups(
      rows,
      (row) => row.responsibleId,
      (row) => row._count._all,
    )
  }
}

async function campaignsSent(db: GoalDb, ctx: GoalMetricContext) {
  const rows = await db.crmCampaign.groupBy({
    by: ['createdById'],
    where: {
      workspaceId: ctx.workspaceId,
      deletedAt: null,
      createdById: { in: ctx.userIds },
      launchedAt: inWindow(ctx),
    },
    _count: { _all: true },
  })
  return fromGroups(
    rows,
    (row) => row.createdById,
    (row) => row._count._all,
  )
}

function wonWhere(ctx: GoalMetricContext) {
  return {
    workspaceId: ctx.workspaceId,
    deletedAt: null,
    ownerId: { in: ctx.userIds },
    wonAt: inWindow(ctx),
  }
}

async function salesWon(db: GoalDb, ctx: GoalMetricContext) {
  const rows = await db.crmOpportunity.groupBy({
    by: ['ownerId'],
    where: wonWhere(ctx),
    _count: { _all: true },
  })
  return fromGroups(
    rows,
    (row) => row.ownerId,
    (row) => row._count._all,
  )
}

async function salesValue(db: GoalDb, ctx: GoalMetricContext) {
  const rows = await db.crmOpportunity.groupBy({
    by: ['ownerId'],
    where: wonWhere(ctx),
    _sum: { amount: true },
  })
  return fromGroups(
    rows,
    (row) => row.ownerId,
    (row) => toNumber(row._sum.amount),
  )
}

/** Monthly recurring revenue of won deals: yearly items count 1/12. */
async function mrr(db: GoalDb, ctx: GoalMetricContext) {
  const items = await db.crmOpportunityLineItem.findMany({
    where: {
      billingType: { in: ['MONTHLY', 'YEARLY'] },
      opportunity: wonWhere(ctx),
    },
    select: {
      total: true,
      billingType: true,
      opportunity: { select: { ownerId: true } },
    },
  })
  const values = fromGroups(
    items,
    (item) => item.opportunity.ownerId,
    (item) => {
      const total = toNumber(item.total)
      return item.billingType === 'YEARLY' ? total / 12 : total
    },
  )
  for (const [userId, amount] of values) {
    values.set(userId, Math.round(amount * 100) / 100)
  }
  return values
}

/** One entry per goal type; a new type is a new entry here. */
export const GOAL_METRICS: Record<GoalMetricKey, GoalMetricDefinition> = {
  LEADS_CAPTURED: {
    label: 'Leads captados',
    description: 'Leads criados em seu nome no período.',
    unit: 'count',
    singular: 'lead captado',
    plural: 'leads captados',
    query: leadsCaptured,
  },
  LEADS_WORKED: {
    label: 'Leads trabalhados',
    description:
      'Leads distintos com tentativa de contato, qualificação, reunião ou apresentação no período.',
    unit: 'count',
    singular: 'lead trabalhado',
    plural: 'leads trabalhados',
    query: leadsWorked,
  },
  LEADS_QUALIFIED: {
    label: 'Leads qualificados',
    description: 'Leads que chegaram a Qualificado (contato efetivo).',
    unit: 'count',
    singular: 'lead qualificado',
    plural: 'leads qualificados',
    query: leadsQualified,
  },
  MEETINGS_DONE: {
    label: 'Reuniões realizadas',
    description: 'Reuniões e demonstrações já realizadas no período.',
    unit: 'count',
    singular: 'reunião',
    plural: 'reuniões',
    query: meetingsDone,
  },
  PROPOSALS_SENT: {
    label: 'Propostas enviadas',
    description: 'Propostas enviadas ao cliente no período.',
    unit: 'count',
    singular: 'proposta',
    plural: 'propostas',
    query: proposalsSent,
  },
  CONTRACTS_SIGNED: {
    label: 'Contratos fechados',
    description: 'Contratos de clientes iniciados no período.',
    unit: 'count',
    singular: 'contrato',
    plural: 'contratos',
    query: contractsSigned,
  },
  CAMPAIGNS_SENT: {
    label: 'Campanhas disparadas',
    description: 'Campanhas lançadas por você no período.',
    unit: 'count',
    singular: 'campanha',
    plural: 'campanhas',
    query: campaignsSent,
  },
  SALES_WON: {
    label: 'Vendas ganhas',
    description: 'Quantidade de oportunidades ganhas no período.',
    unit: 'count',
    singular: 'venda',
    plural: 'vendas',
    query: salesWon,
  },
  SALES_VALUE: {
    label: 'Valor vendido',
    description: 'Soma do valor das oportunidades ganhas no período.',
    unit: 'money',
    singular: 'venda',
    plural: 'vendas',
    moneySuffix: 'em vendas',
    query: salesValue,
  },
  MRR: {
    label: 'Receita recorrente (MRR)',
    description:
      'Receita mensal recorrente dos itens ganhos; anuais entram divididos por 12.',
    unit: 'money',
    singular: 'MRR',
    plural: 'MRR',
    moneySuffix: 'de MRR',
    query: mrr,
  },
}

export function isMoneyMetric(metric: GoalMetricKey): boolean {
  return GOAL_METRICS[metric].unit === 'money'
}

/** Sum of the metric over `userIds` (a team goal counts every member). */
export function totalOf(values: GoalMetricValues, userIds: string[]): number {
  let total = 0
  for (const userId of userIds) total += values.get(userId) ?? 0
  return Math.round(total * 100) / 100
}
