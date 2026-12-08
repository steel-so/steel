import {
  DEFAULT_REPORT_KPIS,
  REPORT_BLOCK_REPORT_LABELS,
} from '@/src/lib/crm-dashboard-reports/catalog'
import { buildCampaignsReport } from '@/src/lib/crm-reports/campaigns/report'
import { resolvePeriodPreset } from '@/src/lib/crm-reports/filters'
import type {
  ReportKpi,
  ReportResult,
  ReportSeries,
} from '@/src/lib/crm-reports/types'
import { ok, type Result } from '@/src/lib/result'
import {
  REPORT_WIDGET_DEFAULT_PERIOD,
  type SalesConfig,
  type SalesMetricOf,
} from '@/src/schemas/crm-sales-metrics.schema'
import { assertModuleMember } from './authz'
import {
  CrmReportSalesService,
  type SalesPerformanceResult,
} from './crm-report-sales.service'

export type ReportBlockInput = Pick<
  SalesConfig,
  'report' | 'metrics' | 'series' | 'reportPeriod'
>

const DEFAULT_REPORT: NonNullable<SalesConfig['report']> = 'campaigns'
const MAX_RANKING_POINTS = 10

type LoadedReport = ReportResult & {
  tables?: SalesPerformanceResult['tables']
}

function numeric(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/**
 * A KPI of the report, or a column of its total row (the campaigns report
 * keeps delivered, failed and the lead temperatures only in the table).
 */
function kpiOf(result: ReportResult, key: string): ReportKpi | null {
  const kpi = result.kpis.find((item) => item.key === key)
  if (kpi) return kpi
  const column = result.columns.find((item) => item.key === key)
  if (!column) return null
  const total = result.rows.find((row) => row.isTotal === true)
  const value = numeric(total?.[key])
  return {
    key,
    label: column.label,
    format: column.format,
    value: value ?? (column.format === 'int' ? 0 : null),
  }
}

function rankedPoints(
  rows: Record<string, unknown>[],
  key: string,
): ReportSeries['points'] {
  return rows
    .flatMap((row) => {
      const value = numeric(row[key])
      return value === null || value <= 0
        ? []
        : [{ label: String(row.name ?? ''), value }]
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, MAX_RANKING_POINTS)
}

function derivedSeries(
  tables: SalesPerformanceResult['tables'] | undefined,
  key: string,
): ReportSeries | null {
  if (!tables) return null
  switch (key) {
    case 'revenueByUser':
      return {
        key,
        label: 'Receita por vendedor',
        format: 'currency',
        points: rankedPoints(tables.individual.rows, 'revenue'),
      }
    case 'salesByUser':
      return {
        key,
        label: 'Vendas por vendedor',
        format: 'int',
        points: rankedPoints(tables.individual.rows, 'sales'),
      }
    case 'goalAttainmentByUser':
      return {
        key,
        label: 'Metas por vendedor',
        format: 'percent',
        points: rankedPoints(tables.individual.rows, 'goalAttainment'),
      }
    case 'revenueByTeam':
      return {
        key,
        label: 'Receita por equipe',
        format: 'currency',
        points: rankedPoints(tables.team.rows, 'revenue'),
      }
    case 'goalAttainmentByTeam':
      return {
        key,
        label: 'Metas por equipe',
        format: 'percent',
        points: rankedPoints(tables.team.rows, 'goalAttainment'),
      }
    default:
      return null
  }
}

async function loadReport(
  workspaceId: string,
  report: NonNullable<SalesConfig['report']>,
  period: NonNullable<SalesConfig['reportPeriod']>,
  now: Date,
  actorId: string | undefined,
): Promise<Result<LoadedReport>> {
  const filters = resolvePeriodPreset(period, now)
  if (report === 'campaigns')
    return buildCampaignsReport(workspaceId, filters, now)
  return actorId
    ? CrmReportSalesService.run(actorId, workspaceId, filters, now)
    : CrmReportSalesService.runForWorkspace(workspaceId, filters, now)
}

function windowOf(
  report: NonNullable<SalesConfig['report']>,
  result: LoadedReport,
) {
  return {
    report,
    title: result.title || REPORT_BLOCK_REPORT_LABELS[report],
    from: result.filters.from.toISOString(),
    to: result.filters.to.toISOString(),
  }
}

export const CrmDashboardReportMetricsService = {
  /**
   * One block of a report as a dashboard metric: the KPIs or one series the
   * report computes for the period. `actorId` is the viewer of the workspace
   * route (the report's own visibility rules apply); the TV passes none.
   */
  async compute(
    workspaceId: string,
    input: ReportBlockInput & { kind: 'report-kpis' | 'report-series' },
    now: Date = new Date(),
    actorId?: string,
  ): Promise<
    Result<SalesMetricOf<'report-kpis'> | SalesMetricOf<'report-series'>>
  > {
    if (actorId) {
      const access = await assertModuleMember(actorId, workspaceId, 'CRM', {
        resource: 'reports',
        action: 'VIEW',
      })
      if (!access.ok) return access
    }

    const report = input.report ?? DEFAULT_REPORT
    const period = input.reportPeriod ?? REPORT_WIDGET_DEFAULT_PERIOD
    const loaded = await loadReport(workspaceId, report, period, now, actorId)
    if (!loaded.ok) return loaded
    const result = loaded.value
    const window = windowOf(report, result)

    if (input.kind === 'report-kpis') {
      const keys = input.metrics?.length
        ? input.metrics
        : DEFAULT_REPORT_KPIS[report]
      return ok({
        kind: 'report-kpis',
        ...window,
        kpis: keys.flatMap((key) => {
          const kpi = kpiOf(result, key)
          return kpi ? [{ ...kpi, hint: kpi.hint ?? null }] : []
        }),
      })
    }

    const series =
      (input.series
        ? (result.series?.find((item) => item.key === input.series) ??
          derivedSeries(result.tables, input.series))
        : null) ?? null
    return ok({ kind: 'report-series', ...window, series })
  },
}
