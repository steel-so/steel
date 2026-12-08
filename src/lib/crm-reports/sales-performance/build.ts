import type { CrmLeadStageValue } from '@/src/lib/crm-funnel'
import type { ReportKpi, ReportSeries } from '../types'
import {
  type DURATION_KPI_KEYS,
  MEDIAN_SUFFIX,
  SALES_KPI_DEFINITIONS,
  type SalesKpiKey,
} from './definitions'
import {
  computeFunnel,
  type FunnelEvent,
  type FunnelResult,
  firstEntryByLead,
} from './funnel'
import {
  attainmentByTeam,
  attainmentByUser,
  type GoalAttainmentRow,
  overallAttainment,
} from './goals'
import { annualize, monthKey, monthKeysBetween, monthLabel } from './revenue'
import { mean, round, secondsBetween, summarize } from './stats'

export interface UserInfo {
  id: string
  name: string
}

export interface TeamInfo {
  id: string
  name: string
  memberIds: string[]
}

export interface CohortLead {
  id: string
  stage: CrmLeadStageValue
  createdAt: Date
  firstContactAt: Date | null
  firstProposalAt: Date | null
}

export interface ClosedLead {
  id: string
  createdAt: Date
  closedAt: Date
  result: 'WON' | 'LOST'
}

export interface UserActivity {
  userId: string
  contacts: number
  meetings: number
  proposals: number
  workedLeadIds: string[]
}

export interface SaleRow {
  ownerId: string | null
  amount: number
  monthlyRecurring: number
  at: Date
}

export interface SalesPerformanceInput {
  from: Date
  to: Date
  timeZone: string
  /** Rows of the individual table: the users the actor may see. */
  users: UserInfo[]
  teams: TeamInfo[]
  showTeams: boolean
  cohort: CohortLead[]
  stageEvents: FunnelEvent[]
  closed: ClosedLead[]
  activity: UserActivity[]
  sales: SaleRow[]
  replies: {
    leadReplies: number[]
    agentReplies: { userId: string | null; seconds: number }[]
    firstResponses: number[]
  }
  /** Monthly recurring value of each active customer contract in view. */
  contractMonthly: number[]
  goals: GoalAttainmentRow[]
}

export type TableRow = Record<string, unknown>

export interface SalesPerformanceOutput {
  kpis: ReportKpi[]
  userRows: TableRow[]
  teamRows: TableRow[]
  funnel: FunnelResult
  series: ReportSeries[]
}

interface Accumulator {
  contacts: number
  meetings: number
  proposals: number
  sales: number
  revenue: number
  worked: Set<string>
  responses: number[]
}

const empty = (): Accumulator => ({
  contacts: 0,
  meetings: 0,
  proposals: 0,
  sales: 0,
  revenue: 0,
  worked: new Set(),
  responses: [],
})

function metricsRow(acc: Accumulator, goalAttainment: number | null) {
  return {
    leadsWorked: acc.worked.size,
    contacts: acc.contacts,
    meetings: acc.meetings,
    proposals: acc.proposals,
    sales: acc.sales,
    revenue: round(acc.revenue),
    ticket: acc.sales > 0 ? round(acc.revenue / acc.sales) : null,
    responseTime: summarize(acc.responses)?.mean ?? null,
    goalAttainment,
  }
}

function rank(rows: TableRow[]): TableRow[] {
  const sorted = [...rows].sort(
    (a, b) =>
      (b.revenue as number) - (a.revenue as number) ||
      (b.sales as number) - (a.sales as number) ||
      (b.leadsWorked as number) - (a.leadsWorked as number) ||
      String(a.name).localeCompare(String(b.name), 'pt-BR'),
  )
  return sorted.map((row, index) => ({ ...row, rank: index + 1 }))
}

function durationKpis(
  key: (typeof DURATION_KPI_KEYS)[number],
  values: number[],
): ReportKpi[] {
  const summary = summarize(values)
  const definition = SALES_KPI_DEFINITIONS[key]
  return [
    {
      key,
      label: definition.label,
      value: summary?.mean ?? null,
      format: 'duration',
      hint: definition.hint,
    },
    {
      key: `${key}${MEDIAN_SUFFIX}`,
      label: `${definition.label} (mediana)`,
      value: summary?.median ?? null,
      format: 'duration',
      hint: `Mediana da mesma medida (${summary?.count ?? 0} amostras): metade dos casos ficou abaixo deste valor.`,
    },
  ]
}

function valueKpi(key: SalesKpiKey, value: number | null): ReportKpi {
  const definition = SALES_KPI_DEFINITIONS[key]
  return {
    key,
    label: definition.label,
    value,
    format: definition.format,
    hint: definition.hint,
  }
}

export function buildSalesPerformance(
  input: SalesPerformanceInput,
): SalesPerformanceOutput {
  const funnel = computeFunnel(input.cohort, input.stageEvents)
  const proposalEntries = firstEntryByLead(input.stageEvents, 'PROPOSAL_SENT')

  const toFirstContact = input.cohort.flatMap((lead) =>
    lead.firstContactAt
      ? [secondsBetween(lead.createdAt, lead.firstContactAt)]
      : [],
  )
  const toProposal = input.cohort.flatMap((lead) => {
    const sentAt = lead.firstProposalAt ?? proposalEntries.get(lead.id) ?? null
    return sentAt ? [secondsBetween(lead.createdAt, sentAt)] : []
  })
  const toClose = input.closed.map((lead) =>
    secondsBetween(lead.createdAt, lead.closedAt),
  )
  const wonLeads = input.closed.filter((lead) => lead.result === 'WON')
  const cycle = wonLeads.map((lead) =>
    secondsBetween(lead.createdAt, lead.closedAt),
  )

  const revenue = round(input.sales.reduce((sum, sale) => sum + sale.amount, 0))
  const newMrr = round(
    input.sales.reduce((sum, sale) => sum + sale.monthlyRecurring, 0),
  )
  const mrr = round(
    input.contractMonthly.reduce((sum, value) => sum + value, 0),
  )

  const kpis: ReportKpi[] = [
    ...durationKpis('leadResponseTime', input.replies.leadReplies),
    ...durationKpis('userFirstResponse', input.replies.firstResponses),
    ...durationKpis(
      'userResponseTime',
      input.replies.agentReplies.map((reply) => reply.seconds),
    ),
    ...durationKpis('captureToFirstContact', toFirstContact),
    ...durationKpis('captureToProposal', toProposal),
    ...durationKpis('captureToClose', toClose),
    ...durationKpis('salesCycle', cycle),
    valueKpi('leadsCaptured', funnel.total),
    valueKpi('conversionRate', funnel.overallConversion),
    valueKpi('salesCount', input.sales.length),
    valueKpi('totalRevenue', revenue),
    valueKpi(
      'averageTicket',
      input.sales.length > 0 ? round(revenue / input.sales.length) : null,
    ),
    valueKpi('newMrr', newMrr),
    valueKpi('mrr', mrr),
    valueKpi('arr', annualize(mrr)),
    valueKpi('goalAttainment', overallAttainment(input.goals)),
  ]

  const accumulators = new Map<string, Accumulator>(
    input.users.map((user) => [user.id, empty()]),
  )
  const accumulatorOf = (userId: string) => accumulators.get(userId)
  for (const activity of input.activity) {
    const acc = accumulatorOf(activity.userId)
    if (!acc) continue
    acc.contacts += activity.contacts
    acc.meetings += activity.meetings
    acc.proposals += activity.proposals
    for (const leadId of activity.workedLeadIds) acc.worked.add(leadId)
  }
  for (const sale of input.sales) {
    const acc = sale.ownerId ? accumulatorOf(sale.ownerId) : undefined
    if (!acc) continue
    acc.sales += 1
    acc.revenue += sale.amount
  }
  for (const reply of input.replies.agentReplies) {
    const acc = reply.userId ? accumulatorOf(reply.userId) : undefined
    acc?.responses.push(reply.seconds)
  }

  const byUser = attainmentByUser(input.goals)
  const userRows = rank(
    input.users.map((user) => ({
      userId: user.id,
      name: user.name,
      ...metricsRow(
        accumulators.get(user.id) ?? empty(),
        byUser.get(user.id) ?? null,
      ),
    })),
  )

  const byTeam = attainmentByTeam(input.goals)
  const visibleIds = new Set(input.users.map((user) => user.id))
  const teamRows = input.showTeams
    ? rank(
        input.teams.flatMap((team) => {
          const members = team.memberIds.filter((id) => visibleIds.has(id))
          if (members.length === 0) return []
          const total = empty()
          for (const id of members) {
            const acc = accumulators.get(id)
            if (!acc) continue
            total.contacts += acc.contacts
            total.meetings += acc.meetings
            total.proposals += acc.proposals
            total.sales += acc.sales
            total.revenue += acc.revenue
            for (const leadId of acc.worked) total.worked.add(leadId)
            total.responses.push(...acc.responses)
          }
          return [
            {
              teamId: team.id,
              name: team.name,
              members: members.length,
              ...metricsRow(total, byTeam.get(team.id) ?? null),
            },
          ]
        }),
      )
    : []

  return {
    kpis,
    userRows,
    teamRows,
    funnel,
    series: buildSeries(input, funnel, wonLeads),
  }
}

function buildSeries(
  input: SalesPerformanceInput,
  funnel: FunnelResult,
  wonLeads: ClosedLead[],
): ReportSeries[] {
  const months = monthKeysBetween(input.from, input.to, input.timeZone)

  const cycleByMonth = new Map<string, number[]>()
  for (const lead of wonLeads) {
    const key = monthKey(lead.closedAt, input.timeZone)
    const list = cycleByMonth.get(key) ?? []
    list.push(secondsBetween(lead.createdAt, lead.closedAt))
    cycleByMonth.set(key, list)
  }
  const revenueByMonth = new Map<string, number>()
  for (const sale of input.sales) {
    const key = monthKey(sale.at, input.timeZone)
    revenueByMonth.set(key, (revenueByMonth.get(key) ?? 0) + sale.amount)
  }

  return [
    {
      key: 'funnel',
      label: 'Leads por etapa do funil',
      format: 'int',
      points: funnel.rows.map((row) => ({
        label: row.label,
        value: row.reached,
      })),
    },
    {
      key: 'cycleTrend',
      label: 'Ciclo de venda por mês',
      format: 'duration',
      points: months.flatMap((key) => {
        const value = mean(cycleByMonth.get(key) ?? [])
        return value === null
          ? []
          : [{ label: monthLabel(key), value: Math.round(value) }]
      }),
    },
    {
      key: 'revenueTrend',
      label: 'Receita por mês',
      format: 'currency',
      points: months.map((key) => ({
        label: monthLabel(key),
        value: round(revenueByMonth.get(key) ?? 0),
      })),
    },
    {
      key: 'conversionByStage',
      label: 'Conversão para a próxima etapa',
      format: 'percent',
      points: funnel.rows.flatMap((row) =>
        row.conversion === null
          ? []
          : [{ label: row.label, value: row.conversion }],
      ),
    },
  ]
}
