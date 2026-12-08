import type { Result } from '@/src/lib/result'

export type ReportFormat =
  | 'text'
  | 'int'
  | 'percent'
  | 'currency'
  | 'duration'
  | 'date'

export interface ReportFilters {
  from: Date
  to: Date
  campaignIds?: string[]
  origins?: string[]
  productIds?: string[]
  segments?: string[]
  channels?: ('EMAIL' | 'WHATSAPP')[]
  userIds?: string[]
  teamIds?: string[]
  stages?: string[]
  temperatures?: ('COLD' | 'WARM' | 'HOT')[]
  states?: string[]
  customerStatus?: ('ACTIVE' | 'INACTIVE')[]
}

export interface ReportColumn {
  key: string
  label: string
  format: ReportFormat
}

export interface ReportKpi {
  key: string
  label: string
  value: number | null
  format: ReportFormat
  hint?: string
}

export interface ReportSeriesPoint {
  label: string
  value: number
}

export interface ReportSeries {
  key: string
  label: string
  format: ReportFormat
  points: ReportSeriesPoint[]
}

export interface ReportResult {
  id: string
  title: string
  generatedAt: string
  filters: ReportFilters
  kpis: ReportKpi[]
  columns: ReportColumn[]
  rows: Record<string, unknown>[]
  series?: ReportSeries[]
}

export interface ReportDefinition {
  id: string
  title: string
  description: string
  run(
    workspaceId: string,
    actorId: string,
    filters: ReportFilters,
  ): Promise<Result<ReportResult>>
}
