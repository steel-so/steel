import { useQuery } from '@tanstack/react-query'
import type { CrmCampaignLinkClickPageDTO } from '@/types/crm-campaign'
import { apiFetch } from './_fetch'

export function useCrmCampaignLinkClicks(
  workspaceId: string,
  campaignId: string,
  page: number,
  url: string,
) {
  return useQuery({
    queryKey: ['crm-campaign-link-clicks', workspaceId, campaignId, page, url],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: '20' })
      if (url) params.set('url', url)
      return apiFetch<CrmCampaignLinkClickPageDTO>(
        `/api/workspaces/${workspaceId}/crm/campaigns/${campaignId}/link-clicks?${params}`,
        undefined,
        'Erro ao buscar os cliques',
      )
    },
  })
}
