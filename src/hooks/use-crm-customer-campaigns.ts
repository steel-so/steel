'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { CrmCustomerCampaignPresetId } from '@/src/schemas/crm-customer-campaign.schema'
import type {
  CrmCampaignRecoveryDTO,
  CrmCustomerCampaignCreatedDTO,
  CrmCustomerCampaignPresetDTO,
} from '@/types/crm-customer-campaign'
import { apiFetch, apiFetchJson } from './_fetch'
import { crmCampaignKeys } from './use-crm-campaigns'

const base = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/campaigns`

export const crmCustomerCampaignKeys = {
  presets: (ws: string) => ['crm-customer-campaign-presets', ws] as const,
  recovery: (ws: string, id: string) =>
    ['crm-campaign-recovery', ws, id] as const,
}

export function useCrmCustomerCampaignPresets(
  workspaceId: string,
  enabled = true,
) {
  return useQuery({
    queryKey: crmCustomerCampaignKeys.presets(workspaceId),
    queryFn: () =>
      apiFetch<CrmCustomerCampaignPresetDTO[]>(
        `${base(workspaceId)}/presets`,
        undefined,
        'Erro ao buscar as campanhas prontas',
      ),
    enabled,
    staleTime: 5 * 60 * 1000,
  })
}

export function useCreateCrmCampaignFromPreset(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      presetId: CrmCustomerCampaignPresetId
      name?: string
    }) =>
      apiFetchJson<CrmCustomerCampaignCreatedDTO>(
        `${base(workspaceId)}/presets`,
        'POST',
        input,
        'Erro ao criar a campanha',
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: crmCampaignKeys.list(workspaceId),
      }),
  })
}

export function useCrmCampaignRecovery(
  workspaceId: string,
  campaignId: string,
  enabled = true,
) {
  return useQuery({
    queryKey: crmCustomerCampaignKeys.recovery(workspaceId, campaignId),
    queryFn: () =>
      apiFetch<CrmCampaignRecoveryDTO>(
        `${base(workspaceId)}/${campaignId}/recovery`,
        undefined,
        'Erro ao buscar os clientes recuperados',
      ),
    enabled,
  })
}
