import { useQuery } from '@tanstack/react-query'
import type { CrmEmailClickRateDTO } from '@/types/crm-email-marketing'
import { apiFetch } from './_fetch'

export function useCrmEmailClickRate(workspaceId: string) {
  return useQuery({
    queryKey: ['crm-email-click-rate', workspaceId],
    queryFn: () =>
      apiFetch<CrmEmailClickRateDTO>(
        `/api/workspaces/${workspaceId}/crm/email-click-rate`,
        undefined,
        'Erro ao buscar a taxa de clique',
      ),
  })
}
