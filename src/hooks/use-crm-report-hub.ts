import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ReportResult } from '@/src/lib/crm-reports/types'
import type {
  CrmReportEntryDTO,
  CrmReportFilterOptionsDTO,
  CrmReportSavedViewDTO,
} from '@/types/crm-report-hub'
import { apiFetch, apiFetchJson, apiSend } from './_fetch'

const base = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/reports`

export function reportDownloadUrl(
  workspaceId: string,
  reportKey: string,
  format: 'csv' | 'xlsx' | 'pdf',
  query: string,
) {
  const params = new URLSearchParams(query)
  params.set('format', format)
  return `${base(workspaceId)}/${reportKey}?${params.toString()}`
}

export function useCrmReportCatalog(workspaceId: string) {
  return useQuery({
    queryKey: ['crm-report-catalog', workspaceId],
    queryFn: () =>
      apiFetch<CrmReportEntryDTO[]>(
        `${base(workspaceId)}/catalog`,
        undefined,
        'Erro ao buscar relatórios',
      ),
    enabled: !!workspaceId,
    staleTime: 60 * 1000,
  })
}

export function useDuplicateCrmReportEntry(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (entryId: string) =>
      apiFetchJson<CrmReportEntryDTO>(
        `${base(workspaceId)}/catalog/${entryId}/duplicate`,
        'POST',
        {},
        'Erro ao duplicar o relatório',
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ['crm-report-catalog', workspaceId],
      }),
  })
}

export function useDeleteCrmReportEntry(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (entryId: string) =>
      apiSend(
        `${base(workspaceId)}/catalog/${entryId}`,
        { method: 'DELETE' },
        'Erro ao excluir o relatório',
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ['crm-report-catalog', workspaceId],
      }),
  })
}

export function useCrmReportFilterOptions(workspaceId: string) {
  return useQuery({
    queryKey: ['crm-report-filter-options', workspaceId],
    queryFn: () =>
      apiFetch<CrmReportFilterOptionsDTO>(
        `${base(workspaceId)}/filter-options`,
        undefined,
        'Erro ao buscar as opções de filtro',
      ),
    enabled: !!workspaceId,
    staleTime: 5 * 60 * 1000,
  })
}

export function useCrmReportRun(
  workspaceId: string,
  reportKey: string,
  query: string,
  enabled = true,
) {
  return useQuery({
    queryKey: ['crm-report-run', workspaceId, reportKey, query],
    queryFn: () =>
      apiFetch<ReportResult>(
        `${base(workspaceId)}/${reportKey}?${query}`,
        undefined,
        'Erro ao gerar o relatório',
      ),
    enabled: !!workspaceId && enabled,
    staleTime: 30 * 1000,
  })
}

export function useCrmReportSavedView(workspaceId: string, reportKey: string) {
  return useQuery({
    queryKey: ['crm-report-view', workspaceId, reportKey],
    queryFn: () =>
      apiFetch<CrmReportSavedViewDTO | null>(
        `${base(workspaceId)}/${reportKey}/view`,
        undefined,
        'Erro ao buscar a visão salva',
      ),
    enabled: !!workspaceId,
    staleTime: Number.POSITIVE_INFINITY,
  })
}

export function useSaveCrmReportView(workspaceId: string, reportKey: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (filters: Record<string, string>) =>
      apiFetchJson<CrmReportSavedViewDTO>(
        `${base(workspaceId)}/${reportKey}/view`,
        'PUT',
        { filters },
        'Erro ao salvar a visão',
      ),
    onSuccess: (view) =>
      queryClient.setQueryData(
        ['crm-report-view', workspaceId, reportKey],
        view,
      ),
  })
}

export function useClearCrmReportView(workspaceId: string, reportKey: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      apiSend(
        `${base(workspaceId)}/${reportKey}/view`,
        { method: 'DELETE' },
        'Erro ao limpar a visão',
      ),
    onSuccess: () =>
      queryClient.setQueryData(
        ['crm-report-view', workspaceId, reportKey],
        null,
      ),
  })
}
