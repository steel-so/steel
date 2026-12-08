import type { CrmDashboardSettings } from '@/src/schemas/crm-dashboard.schema'
import type { SalesConfig } from '@/src/schemas/crm-sales-metrics.schema'
import type { DashboardTemplateWidget } from '@/src/services/crm-dashboard-templates'

/**
 * Default CRM > Painéis dashboards provisioned per workspace. They own the
 * visual half of what CRM > Relatórios computes: KPI cards, funnels and
 * trends read the report queries through the "Vendas" widget kit
 * (`report-kpis` / `report-series`), while the reports keep tables, filters
 * and export. `templateKey` is stored in `CrmDashboard.settings` and makes
 * provisioning idempotent.
 */

export interface SystemDashboardTemplate {
  templateKey: string
  title: string
  settings: CrmDashboardSettings
  widgets: DashboardTemplateWidget[]
}

type Report = NonNullable<SalesConfig['report']>

function block(
  report: Report,
  page: number,
  [x, y, w, h]: [number, number, number, number],
  config: Pick<SalesConfig, 'kind' | 'title'> &
    Partial<Pick<SalesConfig, 'metrics' | 'series'>>,
): DashboardTemplateWidget {
  return {
    type: 'SALES',
    page,
    x,
    y,
    w,
    h,
    config: {
      period: 'month',
      stalledDays: 14,
      report,
      reportPeriod: '30d',
      ...config,
    },
  }
}

const campaigns = (
  page: number,
  layout: [number, number, number, number],
  config: Parameters<typeof block>[3],
) => block('campaigns', page, layout, config)

const performance = (
  page: number,
  layout: [number, number, number, number],
  config: Parameters<typeof block>[3],
) => block('sales-performance', page, layout, config)

export const CRM_CAMPAIGNS_DASHBOARD: SystemDashboardTemplate = {
  templateKey: 'crm-campaigns',
  title: 'Campanhas',
  settings: { pages: ['Disparos', 'Resultados'], rotateSeconds: 0 },
  widgets: [
    campaigns(0, [0, 0, 12, 5], {
      kind: 'report-kpis',
      title: 'Disparos',
      metrics: [
        'campaigns',
        'recipients',
        'sent',
        'delivered',
        'opened',
        'failed',
        'clicks',
        'replies',
      ],
    }),
    campaigns(0, [0, 5, 7, 8], {
      kind: 'report-series',
      title: 'Funil das campanhas',
      series: 'funnel',
    }),
    campaigns(0, [7, 5, 5, 8], {
      kind: 'report-series',
      title: 'Abertos/lidos por canal',
      series: 'channel-engaged',
    }),
    campaigns(1, [0, 0, 12, 6], {
      kind: 'report-kpis',
      title: 'Leads e vendas',
      metrics: [
        'leads',
        'leadsHot',
        'leadsWarm',
        'leadsCold',
        'leadsQualified',
        'opportunities',
        'proposals',
        'won',
        'lost',
        'revenue',
        'conversionRecipients',
        'conversionLeads',
      ],
    }),
    campaigns(1, [0, 6, 12, 4], {
      kind: 'report-kpis',
      title: 'Investimento e custos',
      metrics: [
        'investment',
        'costPerLead',
        'costPerOpportunity',
        'costPerSale',
      ],
    }),
    campaigns(1, [0, 10, 12, 7], {
      kind: 'report-series',
      title: 'Receita por campanha',
      series: 'revenue-by-campaign',
    }),
  ],
}

export const CRM_SALES_PERFORMANCE_DASHBOARD: SystemDashboardTemplate = {
  templateKey: 'crm-sales-performance',
  title: 'Desempenho comercial',
  settings: {
    pages: ['Tempos', 'Conversão e receita', 'Equipe'],
    rotateSeconds: 0,
  },
  widgets: [
    performance(0, [0, 0, 12, 6], {
      kind: 'report-kpis',
      title: 'Tempos de resposta e ciclo',
      metrics: [
        'leadResponseTime',
        'userResponseTime',
        'userFirstResponse',
        'captureToFirstContact',
        'captureToProposal',
        'captureToClose',
        'salesCycle',
      ],
    }),
    performance(0, [0, 6, 12, 7], {
      kind: 'report-series',
      title: 'Ciclo de venda por mês',
      series: 'cycleTrend',
    }),
    performance(1, [0, 0, 12, 6], {
      kind: 'report-kpis',
      title: 'Conversão e receita',
      metrics: [
        'leadsCaptured',
        'conversionRate',
        'salesCount',
        'totalRevenue',
        'averageTicket',
        'newMrr',
        'mrr',
        'arr',
      ],
    }),
    performance(1, [0, 6, 4, 8], {
      kind: 'report-series',
      title: 'Funil de conversão',
      series: 'funnel',
    }),
    performance(1, [4, 6, 4, 8], {
      kind: 'report-series',
      title: 'Conversão por etapa',
      series: 'conversionByStage',
    }),
    performance(1, [8, 6, 4, 8], {
      kind: 'report-series',
      title: 'Receita por mês',
      series: 'revenueTrend',
    }),
    performance(2, [0, 0, 12, 3], {
      kind: 'report-kpis',
      title: 'Metas',
      metrics: ['goalAttainment'],
    }),
    performance(2, [0, 3, 6, 8], {
      kind: 'report-series',
      title: 'Receita por vendedor',
      series: 'revenueByUser',
    }),
    performance(2, [6, 3, 6, 8], {
      kind: 'report-series',
      title: 'Metas por vendedor',
      series: 'goalAttainmentByUser',
    }),
    performance(2, [0, 11, 6, 7], {
      kind: 'report-series',
      title: 'Receita por equipe',
      series: 'revenueByTeam',
    }),
    performance(2, [6, 11, 6, 7], {
      kind: 'report-series',
      title: 'Metas por equipe',
      series: 'goalAttainmentByTeam',
    }),
  ],
}

export const SYSTEM_CRM_DASHBOARDS: readonly SystemDashboardTemplate[] = [
  CRM_CAMPAIGNS_DASHBOARD,
  CRM_SALES_PERFORMANCE_DASHBOARD,
]
