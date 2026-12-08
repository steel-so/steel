'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  CreateCrmCustomerOpportunityDTO,
  CrmCustomerOpportunitiesDTO,
  CrmRecommendationDTO,
  CrmRenewalBoardDTO,
  ListCrmRenewalsQuery,
  UpdateCrmRenewalStatusDTO,
} from '@/src/schemas/crm-customer-growth.schema'
import type { CrmCustomerContractDTO } from '@/src/schemas/crm-customer-record.schema'
import type { CrmOpportunityDTO } from '@/types/crm-opportunity'
import { apiFetch, apiFetchJson } from './_fetch'
import { crmCustomerRecordKeys } from './use-crm-customer-records'

/** Deals, expansion suggestions and renewals of the customers. */

const base = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/customers`

export const crmCustomerGrowthKeys = {
  all: (workspaceId: string) => ['crm-customer-growth', workspaceId] as const,
  opportunities: (workspaceId: string, customerId: string) =>
    ['crm-customer-growth', workspaceId, 'opportunities', customerId] as const,
  recommendations: (workspaceId: string, customerId: string) =>
    [
      'crm-customer-growth',
      workspaceId,
      'recommendations',
      customerId,
    ] as const,
  renewals: (workspaceId: string, filters: RenewalFilters) =>
    ['crm-customer-growth', workspaceId, 'renewals', filters] as const,
}

export type RenewalFilters = Partial<
  Pick<
    ListCrmRenewalsQuery,
    'bucket' | 'status' | 'ownerId' | 'productId' | 'autoRenew' | 'q'
  >
> & { periodDays?: number }

export function useCrmCustomerOpportunities(
  workspaceId: string,
  customerId: string,
) {
  return useQuery({
    queryKey: crmCustomerGrowthKeys.opportunities(workspaceId, customerId),
    queryFn: () =>
      apiFetch<CrmCustomerOpportunitiesDTO>(
        `${base(workspaceId)}/${customerId}/opportunities`,
        undefined,
        'Erro ao buscar as oportunidades do cliente',
      ),
    enabled: !!workspaceId && !!customerId,
  })
}

export function useCrmCustomerRecommendations(
  workspaceId: string,
  customerId: string,
) {
  return useQuery({
    queryKey: crmCustomerGrowthKeys.recommendations(workspaceId, customerId),
    queryFn: () =>
      apiFetch<CrmRecommendationDTO[]>(
        `${base(workspaceId)}/${customerId}/recommendations`,
        undefined,
        'Erro ao buscar as sugestões de expansão',
      ),
    enabled: !!workspaceId && !!customerId,
    staleTime: 60 * 1000,
  })
}

export function useCreateCrmCustomerOpportunity(
  workspaceId: string,
  customerId: string,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateCrmCustomerOpportunityDTO) =>
      apiFetchJson<CrmOpportunityDTO>(
        `${base(workspaceId)}/${customerId}/opportunities`,
        'POST',
        data,
        'Erro ao criar a oportunidade',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: crmCustomerGrowthKeys.all(workspaceId),
      })
      void queryClient.invalidateQueries({
        queryKey: crmCustomerRecordKeys.all(workspaceId),
      })
    },
  })
}

function renewalsUrl(workspaceId: string, filters: RenewalFilters): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, String(value))
  }
  const query = params.toString()
  return `${base(workspaceId)}/renewals${query ? `?${query}` : ''}`
}

export function useCrmRenewals(workspaceId: string, filters: RenewalFilters) {
  return useQuery({
    queryKey: crmCustomerGrowthKeys.renewals(workspaceId, filters),
    queryFn: () =>
      apiFetch<CrmRenewalBoardDTO>(
        renewalsUrl(workspaceId, filters),
        undefined,
        'Erro ao buscar as renovações',
      ),
    enabled: !!workspaceId,
    staleTime: 30 * 1000,
  })
}

export function useSetCrmRenewalStatus(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      customerId,
      contractId,
      data,
    }: {
      customerId: string
      contractId: string
      data: UpdateCrmRenewalStatusDTO
    }) =>
      apiFetchJson<CrmCustomerContractDTO>(
        `${base(workspaceId)}/${customerId}/contracts/${contractId}/renewal`,
        'PATCH',
        data,
        'Erro ao atualizar a renovação',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: crmCustomerGrowthKeys.all(workspaceId),
      })
      void queryClient.invalidateQueries({
        queryKey: crmCustomerRecordKeys.all(workspaceId),
      })
    },
  })
}
