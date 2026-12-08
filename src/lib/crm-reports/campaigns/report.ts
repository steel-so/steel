import { crmReportTooLarge } from '@/src/errors'
import {
  ATTRIBUTION_WINDOW_DAYS,
  attributeEvent,
  firstTouches,
  subjectKey,
  type Touch,
} from '@/src/lib/crm-reports/campaigns/attribution'
import {
  hasLeadFilters,
  type LeadFacts,
  leadMatches,
} from '@/src/lib/crm-reports/campaigns/lead-filter'
import {
  ALL_CHANNELS,
  addFunnels,
  addResults,
  type CampaignChannel,
  type CampaignFunnel,
  type CampaignResults,
  deriveMetrics,
  emptyFunnel,
  emptyResults,
  funnelFromRecipients,
  type RecipientFacts,
  sumInvestment,
} from '@/src/lib/crm-reports/campaigns/metrics'
import type {
  ReportColumn,
  ReportDefinition,
  ReportFilters,
  ReportKpi,
  ReportResult,
  ReportSeries,
} from '@/src/lib/crm-reports/types'
import { err, ok, type Result } from '@/src/lib/result'
import {
  CrmCampaignReportRepository as Repo,
  type ReportCampaignRow,
  type ReportLeadRow,
} from '@/src/repositories/crm-campaign-report.repository'
import { assertModuleMember } from '@/src/services/authz'

export const CAMPAIGNS_REPORT_ID = 'campaigns'

export const CAMPAIGNS_REPORT_DESCRIPTION = `Funil de cada campanha, do envio à venda, com investimento e custo por resultado. Atribuição: primeiro toque em até ${ATTRIBUTION_WINDOW_DAYS} dias. Um contato pertence à campanha que o alcançou primeiro (mensagem enviada ou conversão no destino); a oportunidade criada em até ${ATTRIBUTION_WINDOW_DAYS} dias depois desse toque é da campanha, e propostas, vendas, perdas e receita seguem a oportunidade. O período filtra as campanhas pela data de início.`

/** Refuse to build a report out of more recipient rows than this. */
export const CAMPAIGNS_REPORT_MAX_RECIPIENTS = 300_000

export const CAMPAIGNS_REPORT_COLUMNS: ReportColumn[] = [
  { key: 'name', label: 'Campanha', format: 'text' },
  { key: 'status', label: 'Status', format: 'text' },
  { key: 'startedAt', label: 'Início', format: 'date' },
  { key: 'channels', label: 'Canais', format: 'text' },
  { key: 'recipients', label: 'Destinatários', format: 'int' },
  { key: 'sent', label: 'Enviados', format: 'int' },
  { key: 'delivered', label: 'Entregues', format: 'int' },
  { key: 'opened', label: 'Abertos/lidos', format: 'int' },
  { key: 'failed', label: 'Falhas', format: 'int' },
  { key: 'clicks', label: 'Cliques', format: 'int' },
  { key: 'replies', label: 'Respostas', format: 'int' },
  { key: 'leads', label: 'Leads', format: 'int' },
  { key: 'leadsCold', label: 'Leads frios', format: 'int' },
  { key: 'leadsWarm', label: 'Leads mornos', format: 'int' },
  { key: 'leadsHot', label: 'Leads quentes', format: 'int' },
  { key: 'leadsQualified', label: 'Leads qualificados', format: 'int' },
  { key: 'opportunities', label: 'Oportunidades', format: 'int' },
  { key: 'proposals', label: 'Propostas enviadas', format: 'int' },
  { key: 'won', label: 'Vendas ganhas', format: 'int' },
  { key: 'lost', label: 'Vendas perdidas', format: 'int' },
  { key: 'revenue', label: 'Receita', format: 'currency' },
  {
    key: 'conversionRecipients',
    label: 'Conversão (vendas/destinatários)',
    format: 'percent',
  },
  {
    key: 'conversionLeads',
    label: 'Conversão (vendas/leads)',
    format: 'percent',
  },
  { key: 'investment', label: 'Investimento', format: 'currency' },
  { key: 'costPerLead', label: 'Custo por lead', format: 'currency' },
  {
    key: 'costPerOpportunity',
    label: 'Custo por oportunidade',
    format: 'currency',
  },
  { key: 'costPerSale', label: 'Custo por venda', format: 'currency' },
]

const STATUS_LABEL: Record<string, string> = {
  SCHEDULED: 'Agendada',
  SENDING: 'Enviando',
  PAUSED: 'Pausada',
  COMPLETED: 'Concluída',
  CANCELED: 'Cancelada',
  FAILED: 'Falhou',
}

function channelsLabel(campaign: ReportCampaignRow): string {
  return [
    campaign.emailEnabled ? 'E-mail' : null,
    campaign.whatsappEnabled ? 'WhatsApp' : null,
  ]
    .filter(Boolean)
    .join(' + ')
}

interface CampaignLine {
  campaign: ReportCampaignRow
  funnel: CampaignFunnel
  results: CampaignResults
}

function toRow(
  line: Pick<CampaignLine, 'funnel' | 'results'>,
  identity: Record<string, unknown>,
  investment: number | null,
  costResults: CampaignResults,
): Record<string, unknown> {
  const { funnel, results } = line
  const metrics = deriveMetrics(funnel.recipients, results, null)
  const costs = deriveMetrics(funnel.recipients, costResults, investment)
  return {
    ...identity,
    recipients: funnel.recipients,
    sent: funnel.total.sent,
    delivered: funnel.total.delivered,
    opened: funnel.total.opened,
    failed: funnel.total.failed,
    clicks: funnel.total.clicked,
    replies: funnel.total.replied,
    ...results,
    conversionRecipients: metrics.conversionRecipients,
    conversionLeads: metrics.conversionLeads,
    investment,
    costPerLead: costs.costPerLead,
    costPerOpportunity: costs.costPerOpportunity,
    costPerSale: costs.costPerSale,
  }
}

function kpi(
  key: string,
  label: string,
  value: number | null,
  format: ReportKpi['format'],
  hint?: string,
): ReportKpi {
  return { key, label, value, format, ...(hint ? { hint } : {}) }
}

function buildSeries(
  funnel: CampaignFunnel,
  results: CampaignResults,
  channels: readonly CampaignChannel[],
  lines: CampaignLine[],
): ReportSeries[] {
  const split = (pick: (f: CampaignFunnel['email']) => number) =>
    [
      channels.includes('EMAIL')
        ? { label: 'E-mail', value: pick(funnel.email) }
        : null,
      channels.includes('WHATSAPP')
        ? { label: 'WhatsApp', value: pick(funnel.whatsapp) }
        : null,
    ].filter((point): point is { label: string; value: number } => !!point)

  return [
    {
      key: 'funnel',
      label: 'Funil',
      format: 'int',
      points: [
        { label: 'Destinatários', value: funnel.recipients },
        { label: 'Enviados', value: funnel.total.sent },
        { label: 'Entregues', value: funnel.total.delivered },
        { label: 'Abertos/lidos', value: funnel.total.opened },
        { label: 'Cliques', value: funnel.total.clicked },
        { label: 'Leads', value: results.leads },
        { label: 'Oportunidades', value: results.opportunities },
        { label: 'Propostas', value: results.proposals },
        { label: 'Vendas', value: results.won },
      ],
    },
    {
      key: 'channel-sent',
      label: 'Enviados por canal',
      format: 'int',
      points: split((f) => f.sent),
    },
    {
      key: 'channel-engaged',
      label: 'Abertos/lidos por canal',
      format: 'int',
      points: split((f) => f.opened),
    },
    {
      key: 'channel-clicked',
      label: 'Cliques por canal',
      format: 'int',
      points: split((f) => f.clicked),
    },
    {
      key: 'revenue-by-campaign',
      label: 'Receita por campanha',
      format: 'currency',
      points: [...lines]
        .filter((line) => line.results.revenue > 0)
        .sort((a, b) => b.results.revenue - a.results.revenue)
        .slice(0, 10)
        .map((line) => ({
          label: line.campaign.name,
          value: line.results.revenue,
        })),
    },
  ]
}

function emptyReport(filters: ReportFilters, now: Date): ReportResult {
  return assemble(filters, now, [], emptyFunnel(), emptyResults(), null, [])
}

function assemble(
  filters: ReportFilters,
  now: Date,
  lines: CampaignLine[],
  funnel: CampaignFunnel,
  results: CampaignResults,
  investment: number | null,
  rows: Record<string, unknown>[],
  costResults: CampaignResults = results,
): ReportResult {
  const channels = filters.channels?.length ? filters.channels : ALL_CHANNELS
  const totals = deriveMetrics(funnel.recipients, results, null)
  const costs = deriveMetrics(funnel.recipients, costResults, investment)
  const openedRate =
    funnel.total.sent > 0 ? funnel.total.opened / funnel.total.sent : null

  const kpis: ReportKpi[] = [
    kpi('campaigns', 'Campanhas', lines.length, 'int'),
    kpi('recipients', 'Destinatários', funnel.recipients, 'int'),
    kpi('sent', 'Enviados', funnel.total.sent, 'int'),
    kpi(
      'opened',
      'Abertos/lidos',
      funnel.total.opened,
      'int',
      openedRate === null
        ? undefined
        : `${(openedRate * 100).toFixed(1).replace('.', ',')}% dos enviados`,
    ),
    kpi('clicks', 'Cliques', funnel.total.clicked, 'int'),
    kpi('replies', 'Respostas', funnel.total.replied, 'int'),
    kpi('leads', 'Leads', results.leads, 'int'),
    kpi('opportunities', 'Oportunidades', results.opportunities, 'int'),
    kpi('proposals', 'Propostas enviadas', results.proposals, 'int'),
    kpi('won', 'Vendas ganhas', results.won, 'int'),
    kpi('lost', 'Vendas perdidas', results.lost, 'int'),
    kpi('revenue', 'Receita', results.revenue, 'currency'),
    kpi(
      'conversionRecipients',
      'Conversão (vendas/destinatários)',
      totals.conversionRecipients,
      'percent',
    ),
    kpi(
      'conversionLeads',
      'Conversão (vendas/leads)',
      totals.conversionLeads,
      'percent',
    ),
    kpi(
      'investment',
      'Investimento',
      investment,
      'currency',
      investment === null ? 'Informe o investimento nas campanhas' : undefined,
    ),
    kpi(
      'costPerLead',
      'Custo por lead',
      costs.costPerLead,
      'currency',
      'Só campanhas com investimento',
    ),
    kpi(
      'costPerOpportunity',
      'Custo por oportunidade',
      costs.costPerOpportunity,
      'currency',
      'Só campanhas com investimento',
    ),
    kpi(
      'costPerSale',
      'Custo por venda',
      costs.costPerSale,
      'currency',
      'Só campanhas com investimento',
    ),
  ]

  const totalRow = toRow(
    { funnel, results },
    {
      campaignId: null,
      isTotal: true,
      name: 'Total',
      status: '',
      startedAt: null,
      channels: '',
    },
    investment,
    costResults,
  )

  return {
    id: CAMPAIGNS_REPORT_ID,
    title: 'Campanhas',
    generatedAt: now.toISOString(),
    filters,
    kpis,
    columns: CAMPAIGNS_REPORT_COLUMNS,
    rows: rows.length === 0 ? [] : [...rows, totalRow],
    series: buildSeries(funnel, results, channels, lines),
  }
}

export async function buildCampaignsReport(
  workspaceId: string,
  filters: ReportFilters,
  now: Date = new Date(),
): Promise<Result<ReportResult>> {
  const channels = filters.channels?.length ? filters.channels : ALL_CHANNELS

  const campaignsResult = await Repo.listCampaigns(workspaceId, {
    from: filters.from,
    to: filters.to,
    campaignIds: filters.campaignIds,
    productIds: filters.productIds,
    channels: filters.channels,
  })
  if (!campaignsResult.ok) return campaignsResult
  const campaigns = campaignsResult.value
  if (campaigns.length === 0) return ok(emptyReport(filters, now))

  const campaignIds = campaigns.map((campaign) => campaign.id)
  const inScope = new Set(campaignIds)

  const count = await Repo.countRecipients(campaignIds)
  if (!count.ok) return count
  if (count.value > CAMPAIGNS_REPORT_MAX_RECIPIENTS) {
    return err(
      crmReportTooLarge(
        'As campanhas do período têm destinatários demais para um relatório. Reduza o período ou escolha campanhas.',
      ),
    )
  }

  const [recipientsResult, conversionsResult] = await Promise.all([
    Repo.listRecipients(campaignIds),
    Repo.listConversionTouches(campaignIds),
  ])
  if (!recipientsResult.ok) return recipientsResult
  if (!conversionsResult.ok) return conversionsResult
  const recipients = recipientsResult.value

  const leadIds = new Set<string>()
  const personIds = new Set<string>()
  for (const row of [...recipients, ...conversionsResult.value]) {
    if (row.leadId) leadIds.add(row.leadId)
    if (row.personId) personIds.add(row.personId)
  }

  const leadsResult = await Repo.listLeads(
    workspaceId,
    [...leadIds],
    [...personIds],
  )
  if (!leadsResult.ok) return leadsResult
  const leadsById = new Map<string, ReportLeadRow>(
    leadsResult.value.map((lead) => [lead.id, lead]),
  )
  const personToLead = new Map<string, string>()
  for (const lead of leadsResult.value) {
    if (lead.convertedPersonId && !personToLead.has(lead.convertedPersonId)) {
      personToLead.set(lead.convertedPersonId, lead.id)
    }
    if (lead.convertedPersonId) personIds.add(lead.convertedPersonId)
    leadIds.add(lead.id)
  }

  const touchesResult = await Repo.listTouches(
    workspaceId,
    [...leadIds],
    [...personIds],
  )
  if (!touchesResult.ok) return touchesResult
  const touches: Touch[] = []
  for (const row of touchesResult.value) {
    const subject = subjectKey(row.leadId, row.personId, personToLead)
    if (subject)
      touches.push({ campaignId: row.campaignId, subject, at: row.at })
  }
  const first = firstTouches(touches)

  const leadFilters = hasLeadFilters(filters)
  let teamMemberIds = new Set<string>()
  if (filters.teamIds?.length) {
    const members = await Repo.listTeamMemberIds(workspaceId, filters.teamIds)
    if (!members.ok) return members
    teamMemberIds = new Set(members.value)
  }
  let customerStatusByLead = new Map<string, string[]>()
  if (filters.customerStatus?.length) {
    const statuses = await Repo.listCustomerStatusByLead(workspaceId, [
      ...leadIds,
    ])
    if (!statuses.ok) return statuses
    customerStatusByLead = statuses.value
  }

  const passes = (subject: string | null): boolean => {
    if (subject === null) return !leadFilters
    if (subject.startsWith('person:')) return !leadFilters
    const lead = leadsById.get(subject.slice('lead:'.length))
    if (!lead) return false
    if (!leadFilters) return true
    const facts: LeadFacts = lead
    return leadMatches(facts, filters, { teamMemberIds, customerStatusByLead })
  }

  const lines = new Map<string, CampaignLine>(
    campaigns.map((campaign) => [
      campaign.id,
      { campaign, funnel: emptyFunnel(), results: emptyResults() },
    ]),
  )

  const recipientsByCampaign = new Map<string, RecipientFacts[]>()
  for (const row of recipients) {
    if (!passes(subjectKey(row.leadId, row.personId, personToLead))) continue
    const list = recipientsByCampaign.get(row.campaignId) ?? []
    list.push(row)
    recipientsByCampaign.set(row.campaignId, list)
  }
  for (const [campaignId, rows] of recipientsByCampaign) {
    const line = lines.get(campaignId)
    if (line) line.funnel = funnelFromRecipients(rows, channels)
  }

  // Leads: first touch decides; only campaigns of this report get credit.
  const attributedLeadIds: string[] = []
  const attributedPersonIds = new Set<string>()
  for (const [subject, touch] of first) {
    const line = lines.get(touch.campaignId)
    if (!line || !inScope.has(touch.campaignId) || !passes(subject)) continue
    if (subject.startsWith('person:')) {
      attributedPersonIds.add(subject.slice('person:'.length))
      continue
    }
    const lead = leadsById.get(subject.slice('lead:'.length))
    if (!lead) continue
    attributedLeadIds.push(lead.id)
    if (lead.convertedPersonId) attributedPersonIds.add(lead.convertedPersonId)
    line.results.leads += 1
    if (lead.temperature === 'COLD') line.results.leadsCold += 1
    else if (lead.temperature === 'WARM') line.results.leadsWarm += 1
    else if (lead.temperature === 'HOT') line.results.leadsHot += 1
    else line.results.leadsQualified += 1
  }

  const opportunitiesResult = await Repo.listOpportunities(
    workspaceId,
    attributedLeadIds,
    [...attributedPersonIds],
  )
  if (!opportunitiesResult.ok) return opportunitiesResult

  const leadsWithOpportunity = new Set<string>()
  const opportunityCampaign = new Map<string, string>()
  for (const opportunity of opportunitiesResult.value) {
    if (opportunity.leadId) leadsWithOpportunity.add(opportunity.leadId)
    const subject = subjectKey(
      opportunity.leadId,
      opportunity.pointOfContactId,
      personToLead,
    )
    const campaignId = attributeEvent(subject, opportunity.createdAt, first)
    const line = campaignId ? lines.get(campaignId) : undefined
    if (!campaignId || !line || !passes(subject)) continue
    opportunityCampaign.set(opportunity.id, campaignId)
    line.results.opportunities += 1
    if (opportunity.category === 'WON') {
      line.results.won += 1
      line.results.revenue += opportunity.amount
    } else if (opportunity.category === 'LOST') {
      line.results.lost += 1
    }
  }

  // Leads closed by the lead funnel itself, without any opportunity.
  for (const leadId of attributedLeadIds) {
    const lead = leadsById.get(leadId)
    if (!lead?.closeResult || leadsWithOpportunity.has(leadId)) continue
    const subject = `lead:${leadId}`
    const campaignId = attributeEvent(subject, lead.closedAt, first)
    const line = campaignId ? lines.get(campaignId) : undefined
    if (!line) continue
    if (lead.closeResult === 'WON') {
      line.results.won += 1
      line.results.revenue += lead.closedAmount ?? 0
    } else {
      line.results.lost += 1
    }
  }

  const proposalsResult = await Repo.listSentProposals(
    workspaceId,
    [...opportunityCampaign.keys()],
    attributedLeadIds,
  )
  if (!proposalsResult.ok) return proposalsResult
  for (const proposal of proposalsResult.value) {
    let campaignId: string | null = null
    if (proposal.opportunityId) {
      campaignId = opportunityCampaign.get(proposal.opportunityId) ?? null
    } else if (proposal.leadId) {
      campaignId = attributeEvent(
        `lead:${proposal.leadId}`,
        proposal.sentAt,
        first,
      )
    }
    const line = campaignId ? lines.get(campaignId) : undefined
    if (line) line.results.proposals += 1
  }

  const ordered = campaigns.map(
    (campaign) => lines.get(campaign.id) as CampaignLine,
  )
  const total = emptyFunnel()
  const totalResults = emptyResults()
  const investedResults = emptyResults()
  const rows: Record<string, unknown>[] = []
  for (const line of ordered) {
    addFunnels(total, line.funnel)
    addResults(totalResults, line.results)
    const investment = line.campaign.investmentAmount
    if (investment !== null && investment > 0) {
      addResults(investedResults, line.results)
    }
    rows.push(
      toRow(
        line,
        {
          campaignId: line.campaign.id,
          isTotal: false,
          name: line.campaign.name,
          status: STATUS_LABEL[line.campaign.status] ?? line.campaign.status,
          startedAt: (
            line.campaign.startAt ?? line.campaign.createdAt
          ).toISOString(),
          channels: channelsLabel(line.campaign),
        },
        investment,
        line.results,
      ),
    )
  }

  return ok(
    assemble(
      filters,
      now,
      ordered,
      total,
      totalResults,
      sumInvestment(ordered.map((line) => line.campaign.investmentAmount)),
      rows,
      investedResults,
    ),
  )
}

export const campaignsReport: ReportDefinition = {
  id: CAMPAIGNS_REPORT_ID,
  title: 'Campanhas',
  description: CAMPAIGNS_REPORT_DESCRIPTION,
  async run(workspaceId, actorId, filters) {
    const access = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'reports',
      action: 'VIEW',
    })
    if (!access.ok) return access
    return buildCampaignsReport(workspaceId, filters)
  },
}
