import {
  MEDIAN_SUFFIX,
  SALES_KPI_DEFINITIONS,
} from '@/src/lib/crm-reports/sales-performance/definitions'
import type { ReportWidgetReport } from '@/src/schemas/crm-sales-metrics.schema'

export interface ReportBlockOption {
  key: string
  label: string
}

export const REPORT_BLOCK_REPORT_LABELS: Record<ReportWidgetReport, string> = {
  campaigns: 'Campanhas',
  'sales-performance': 'Desempenho comercial',
}

export const CAMPAIGN_KPI_OPTIONS: ReportBlockOption[] = [
  { key: 'campaigns', label: 'Campanhas' },
  { key: 'recipients', label: 'Destinatários' },
  { key: 'sent', label: 'Enviados' },
  { key: 'delivered', label: 'Entregues' },
  { key: 'opened', label: 'Abertos/lidos' },
  { key: 'failed', label: 'Falhas' },
  { key: 'clicks', label: 'Cliques' },
  { key: 'replies', label: 'Respostas' },
  { key: 'leads', label: 'Leads' },
  { key: 'leadsHot', label: 'Leads quentes' },
  { key: 'leadsWarm', label: 'Leads mornos' },
  { key: 'leadsCold', label: 'Leads frios' },
  { key: 'leadsQualified', label: 'Leads qualificados' },
  { key: 'opportunities', label: 'Oportunidades' },
  { key: 'proposals', label: 'Propostas enviadas' },
  { key: 'won', label: 'Vendas ganhas' },
  { key: 'lost', label: 'Vendas perdidas' },
  { key: 'revenue', label: 'Receita' },
  { key: 'conversionRecipients', label: 'Conversão (vendas/destinatários)' },
  { key: 'conversionLeads', label: 'Conversão (vendas/leads)' },
  { key: 'investment', label: 'Investimento' },
  { key: 'costPerLead', label: 'Custo por lead' },
  { key: 'costPerOpportunity', label: 'Custo por oportunidade' },
  { key: 'costPerSale', label: 'Custo por venda' },
]

export const SALES_KPI_OPTIONS: ReportBlockOption[] = Object.entries(
  SALES_KPI_DEFINITIONS,
).flatMap(([key, definition]) => {
  const option = { key, label: definition.label }
  return definition.format === 'duration'
    ? [
        option,
        {
          key: `${key}${MEDIAN_SUFFIX}`,
          label: `${definition.label} (mediana)`,
        },
      ]
    : [option]
})

export const CAMPAIGN_SERIES_OPTIONS: ReportBlockOption[] = [
  { key: 'funnel', label: 'Funil da campanha' },
  { key: 'channel-sent', label: 'Enviados por canal' },
  { key: 'channel-engaged', label: 'Abertos/lidos por canal' },
  { key: 'channel-clicked', label: 'Cliques por canal' },
  { key: 'revenue-by-campaign', label: 'Receita por campanha' },
]

export const SALES_SERIES_OPTIONS: ReportBlockOption[] = [
  { key: 'funnel', label: 'Leads por etapa do funil' },
  { key: 'conversionByStage', label: 'Conversão para a próxima etapa' },
  { key: 'cycleTrend', label: 'Ciclo de venda por mês' },
  { key: 'revenueTrend', label: 'Receita por mês' },
  { key: 'revenueByUser', label: 'Receita por vendedor' },
  { key: 'salesByUser', label: 'Vendas por vendedor' },
  { key: 'goalAttainmentByUser', label: 'Metas por vendedor' },
  { key: 'revenueByTeam', label: 'Receita por equipe' },
  { key: 'goalAttainmentByTeam', label: 'Metas por equipe' },
]

export const REPORT_KPI_OPTIONS: Record<
  ReportWidgetReport,
  ReportBlockOption[]
> = {
  campaigns: CAMPAIGN_KPI_OPTIONS,
  'sales-performance': SALES_KPI_OPTIONS,
}

export const REPORT_SERIES_OPTIONS: Record<
  ReportWidgetReport,
  ReportBlockOption[]
> = {
  campaigns: CAMPAIGN_SERIES_OPTIONS,
  'sales-performance': SALES_SERIES_OPTIONS,
}

/** KPIs shown when a `report-kpis` block names none. */
export const DEFAULT_REPORT_KPIS: Record<ReportWidgetReport, string[]> = {
  campaigns: CAMPAIGN_KPI_OPTIONS.map((option) => option.key),
  'sales-performance': SALES_KPI_OPTIONS.map((option) => option.key),
}
