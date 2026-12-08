import { salesPerformanceReport } from '@/src/services/crm-report-sales.service'
import type { ReportDefinition } from './types'

export const CRM_REPORTS: ReportDefinition[] = [salesPerformanceReport]
