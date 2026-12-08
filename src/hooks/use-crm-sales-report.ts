'use client'

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { CrmSalesPerformanceDTO } from '@/types/crm-report-sales'
import { apiFetch } from './_fetch'

/** Filters as the page holds them: one value per field, `''` = any. */
export interface SalesReportFilterState {
  /** `YYYY-MM-DD`, first day. */
  from: string
  /** `YYYY-MM-DD`, last day (included). */
  to: string
  teamId: string
  userId: string
  origin: string
  temperature: '' | 'COLD' | 'WARM' | 'HOT'
  stage: string
}

export const crmSalesReportKeys = {
  all: (ws: string) => ['crm-sales-report', ws] as const,
  report: (ws: string, query: string) =>
    ['crm-sales-report', ws, query] as const,
}

const dayKey = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')

/** The current month, up to today. */
export function defaultSalesReportFilters(
  today: Date = new Date(),
): SalesReportFilterState {
  return {
    from: dayKey(new Date(today.getFullYear(), today.getMonth(), 1)),
    to: dayKey(today),
    teamId: '',
    userId: '',
    origin: '',
    temperature: '',
    stage: '',
  }
}

export function salesReportQuery(filters: SalesReportFilterState): string {
  const params = new URLSearchParams()
  params.set('from', filters.from)
  params.set('to', filters.to)
  if (filters.teamId) params.set('teamIds', filters.teamId)
  if (filters.userId) params.set('userIds', filters.userId)
  if (filters.origin) params.set('origins', filters.origin)
  if (filters.temperature) params.set('temperatures', filters.temperature)
  if (filters.stage) params.set('stages', filters.stage)
  return params.toString()
}

export function useCrmSalesReport(
  workspaceId: string,
  filters: SalesReportFilterState,
) {
  const query = salesReportQuery(filters)
  return useQuery({
    queryKey: crmSalesReportKeys.report(workspaceId, query),
    queryFn: () =>
      apiFetch<CrmSalesPerformanceDTO>(
        `/api/workspaces/${workspaceId}/crm/reports/sales-performance?${query}`,
        undefined,
        'Erro ao carregar o relatório de desempenho comercial',
      ),
    enabled: !!workspaceId && !!filters.from && !!filters.to,
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  })
}
