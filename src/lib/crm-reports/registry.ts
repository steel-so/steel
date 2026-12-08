import { campaignsReport } from '@/src/lib/crm-reports/campaigns/report'
import type { ReportDefinition } from '@/src/lib/crm-reports/types'
import { salesPerformanceReport } from '@/src/services/crm-report-sales.service'

export const CRM_REPORTS: ReportDefinition[] = [
  campaignsReport,
  salesPerformanceReport,
]

export function findCrmReport(id: string): ReportDefinition | undefined {
  return CRM_REPORTS.find((report) => report.id === id)
}
