'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  CrmOpportunityDTO,
  CrmOpportunityReopeningDTO,
} from '@/types/crm-opportunity'
import { apiFetch, apiFetchJson } from './_fetch'

const base = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/opportunities`

export interface CreateLeadOpportunityInput {
  name: string
  leadId: string
  productId?: string
  amount?: number
  allowDuplicateProduct?: boolean
}

/** Creates an opportunity linked to a lead (a lead can have many). */
export function useCreateLeadOpportunity(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateLeadOpportunityInput) =>
      apiFetchJson<CrmOpportunityDTO>(
        base(workspaceId),
        'POST',
        input,
        'Erro ao criar a oportunidade',
      ),
    onSuccess: (_created, input) => {
      void queryClient.invalidateQueries({
        queryKey: ['crm-lead-links', workspaceId, input.leadId],
      })
    },
  })
}

export interface ReopenOpportunityInput {
  opportunityId: string
  reason: string
  allowDuplicateProduct?: boolean
}

/** Reopens a lost opportunity (reason required). */
export function useReopenOpportunity(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ opportunityId, ...body }: ReopenOpportunityInput) =>
      apiFetchJson<CrmOpportunityDTO>(
        `${base(workspaceId)}/${opportunityId}/reopen`,
        'POST',
        body,
        'Erro ao reabrir a oportunidade',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['crm-lead-links'] })
      void queryClient.invalidateQueries({
        queryKey: ['crm-opportunity-reopenings', workspaceId],
      })
    },
  })
}

export function useOpportunityReopenings(
  workspaceId: string,
  opportunityId: string,
  enabled = true,
) {
  return useQuery({
    queryKey: ['crm-opportunity-reopenings', workspaceId, opportunityId],
    queryFn: () =>
      apiFetch<CrmOpportunityReopeningDTO[]>(
        `${base(workspaceId)}/${opportunityId}/reopenings`,
        undefined,
        'Erro ao buscar as reaberturas',
      ),
    enabled: enabled && !!workspaceId && !!opportunityId,
  })
}
