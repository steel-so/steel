import { reportToCsv } from '@/src/lib/crm-reports/export/csv'
import { reportFileBase } from '@/src/lib/crm-reports/export/summary'
import type { ReportResult } from '@/src/lib/crm-reports/types'

export type ReportExportFormat = 'xlsx' | 'csv' | 'pdf'

export const REPORT_EXPORT_FORMATS: readonly ReportExportFormat[] = [
  'xlsx',
  'csv',
  'pdf',
]

export const REPORT_CONTENT_TYPES: Record<ReportExportFormat, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
  pdf: 'application/pdf',
}

/** Rows beyond which a download is refused (see crmReportTooLarge). */
export const REPORT_EXPORT_MAX_ROWS: Record<ReportExportFormat, number> = {
  csv: 50_000,
  xlsx: 50_000,
  pdf: 1_500,
}

export interface ReportExportFile {
  body: Buffer
  contentType: string
  filename: string
}

export interface ReportExportOptions {
  /** Display names for ids in the filters (campaigns, users, teams, products). */
  names?: Record<string, string>
}

/**
 * Renders a report result as a download. Formats are loaded on demand so a
 * CSV never pulls the PDF renderer.
 */
export async function exportReport(
  result: ReportResult,
  format: ReportExportFormat,
  options: ReportExportOptions = {},
): Promise<ReportExportFile> {
  const base = reportFileBase(result)
  switch (format) {
    case 'csv':
      return {
        body: Buffer.from(reportToCsv(result), 'utf8'),
        contentType: REPORT_CONTENT_TYPES.csv,
        filename: `${base}.csv`,
      }
    case 'xlsx': {
      const { reportToXlsx } = await import('@/src/lib/crm-reports/export/xlsx')
      return {
        body: reportToXlsx(result, options),
        contentType: REPORT_CONTENT_TYPES.xlsx,
        filename: `${base}.xlsx`,
      }
    }
    case 'pdf': {
      const { reportToPdf } = await import('@/src/lib/crm-reports/export/pdf')
      return {
        body: await reportToPdf(result, options.names),
        contentType: REPORT_CONTENT_TYPES.pdf,
        filename: `${base}.pdf`,
      }
    }
  }
}
