import { campaignsReport } from '@/src/lib/crm-reports/campaigns/report'
import type { ReportDefinition } from '@/src/lib/crm-reports/types'

export const CRM_REPORTS: ReportDefinition[] = [campaignsReport]

export function findCrmReport(id: string): ReportDefinition | undefined {
  return CRM_REPORTS.find((report) => report.id === id)
}
