import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  CrmLeadLinkOptionDTO,
  CrmLeadLinksDTO,
} from '@/types/crm-lead-links'
import { apiFetch, apiFetchJson } from './_fetch'

const base = (workspaceId: string, leadId: string) =>
  `/api/workspaces/${workspaceId}/crm/leads/${leadId}/links`

const key = (workspaceId: string, leadId: string) =>
  ['crm-lead-links', workspaceId, leadId] as const

export function useCrmLeadLinks(workspaceId: string, leadId: string) {
  return useQuery({
    queryKey: key(workspaceId, leadId),
    queryFn: () =>
      apiFetch<CrmLeadLinksDTO>(
        base(workspaceId, leadId),
        undefined,
        'Erro ao buscar os vínculos do lead',
      ),
    enabled: !!workspaceId && !!leadId,
  })
}

export type CrmLeadLinksChange =
  | { companyId: string | null }
  | { addOpportunityId: string }
  | { removeOpportunityId: string }

export function useUpdateCrmLeadLinks(workspaceId: string, leadId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (change: CrmLeadLinksChange) =>
      apiFetchJson<CrmLeadLinksDTO>(
        base(workspaceId, leadId),
        'PATCH',
        change,
        'Erro ao atualizar os vínculos',
      ),
    onSuccess: (links) => {
      queryClient.setQueryData(key(workspaceId, leadId), links)
    },
  })
}

export function useCrmLeadLinkOptions(
  workspaceId: string,
  leadId: string,
  kind: 'company' | 'opportunity',
  q: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['crm-lead-link-options', workspaceId, kind, q] as const,
    queryFn: () =>
      apiFetch<CrmLeadLinkOptionDTO[]>(
        `${base(workspaceId, leadId)}/options?kind=${kind}${
          q ? `&q=${encodeURIComponent(q)}` : ''
        }`,
        undefined,
        'Erro ao buscar',
      ),
    enabled: enabled && !!workspaceId,
    staleTime: 30 * 1000,
  })
}
