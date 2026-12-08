import type {
  ReportColumn,
  ReportKpi,
  ReportSeries,
} from '@/src/lib/crm-reports/types'

export interface CrmSalesReportTableDTO {
  columns: ReportColumn[]
  rows: Record<string, unknown>[]
}

/** `GET .../crm/reports/sales-performance` (dates arrive as ISO strings). */
export interface CrmSalesPerformanceDTO {
  id: 'sales-performance'
  title: string
  generatedAt: string
  filters: Record<string, unknown>
  kpis: ReportKpi[]
  columns: ReportColumn[]
  rows: Record<string, unknown>[]
  series?: ReportSeries[]
  tables: {
    individual: CrmSalesReportTableDTO
    team: CrmSalesReportTableDTO
    funnel: CrmSalesReportTableDTO
  }
  scope: { isManager: boolean; seesEveryone: boolean; seesTeams: boolean }
  truncated: string[]
}
