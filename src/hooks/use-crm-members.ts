import { useQuery } from '@tanstack/react-query'
import type { CrmMemberDTO } from '@/types/crm-member'
import { apiFetch } from './_fetch'

export function crmMembersKey(workspaceId: string) {
  return ['crm-members', workspaceId] as const
}

/** Workspace members that can be assigned records in the CRM. */
export function useCrmMembers(workspaceId: string) {
  return useQuery({
    queryKey: crmMembersKey(workspaceId),
    queryFn: () =>
      apiFetch<CrmMemberDTO[]>(
        `/api/workspaces/${workspaceId}/crm/members`,
        undefined,
        'Erro ao carregar os membros',
      ),
    enabled: !!workspaceId,
    staleTime: 60 * 1000,
  })
}
