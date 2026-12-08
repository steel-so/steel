'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  CreateCrmCustomerContractDTO,
  CreateCrmCustomerDTO,
  CrmCustomerContractDTO,
  CrmCustomerDetailDTO,
  CrmCustomerRecordListDTO,
  SetCrmCustomerStatusDTO,
  UpdateCrmCustomerContractDTO,
  UpdateCrmCustomerDTO,
} from '@/src/schemas/crm-customer-record.schema'
import { apiFetch, apiFetchJson } from './_fetch'

/** Stored customers (CRM > Relacionamento > Clientes). */

const base = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/customers`

export const crmCustomerRecordKeys = {
  all: (workspaceId: string) => ['crm-customer-records', workspaceId] as const,
  list: (workspaceId: string) =>
    ['crm-customer-records', workspaceId, 'list'] as const,
  detail: (workspaceId: string, customerId: string) =>
    ['crm-customer-records', workspaceId, 'detail', customerId] as const,
  byLead: (workspaceId: string, leadId: string) =>
    ['crm-customer-records', workspaceId, 'by-lead', leadId] as const,
}

export function useCrmCustomerRecords(workspaceId: string) {
  return useQuery({
    queryKey: crmCustomerRecordKeys.list(workspaceId),
    queryFn: () =>
      apiFetch<CrmCustomerRecordListDTO>(
        `${base(workspaceId)}/records`,
        undefined,
        'Erro ao buscar os clientes',
      ),
    enabled: !!workspaceId,
    staleTime: 30 * 1000,
  })
}

export function useCrmCustomerRecord(workspaceId: string, customerId: string) {
  return useQuery({
    queryKey: crmCustomerRecordKeys.detail(workspaceId, customerId),
    queryFn: () =>
      apiFetch<CrmCustomerDetailDTO>(
        `${base(workspaceId)}/${customerId}`,
        undefined,
        'Erro ao buscar o cliente',
      ),
    enabled: !!workspaceId && !!customerId,
  })
}

/** The customer a lead became (`null` when it is not one). */
export function useCrmCustomerOfLead(workspaceId: string, leadId: string) {
  return useQuery({
    queryKey: crmCustomerRecordKeys.byLead(workspaceId, leadId),
    queryFn: () =>
      apiFetch<{ id: string; status: 'ACTIVE' | 'INACTIVE' } | null>(
        `${base(workspaceId)}/by-lead/${leadId}`,
        undefined,
        'Erro ao buscar o cliente do lead',
      ),
    enabled: !!workspaceId && !!leadId,
    staleTime: 60 * 1000,
  })
}

function useInvalidate(workspaceId: string) {
  const queryClient = useQueryClient()
  return () =>
    queryClient.invalidateQueries({
      queryKey: crmCustomerRecordKeys.all(workspaceId),
    })
}

export function useCreateCrmCustomer(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId)
  return useMutation({
    mutationFn: (data: CreateCrmCustomerDTO) =>
      apiFetchJson<CrmCustomerDetailDTO>(
        `${base(workspaceId)}/records`,
        'POST',
        data,
        'Erro ao cadastrar o cliente',
      ),
    onSuccess: invalidate,
  })
}

export function useUpdateCrmCustomer(workspaceId: string, customerId: string) {
  const invalidate = useInvalidate(workspaceId)
  return useMutation({
    mutationFn: (data: UpdateCrmCustomerDTO) =>
      apiFetchJson<CrmCustomerDetailDTO>(
        `${base(workspaceId)}/${customerId}`,
        'PATCH',
        data,
        'Erro ao salvar o cliente',
      ),
    onSuccess: invalidate,
  })
}

export function useSetCrmCustomerStatus(
  workspaceId: string,
  customerId: string,
) {
  const invalidate = useInvalidate(workspaceId)
  return useMutation({
    mutationFn: (data: SetCrmCustomerStatusDTO) =>
      apiFetchJson<CrmCustomerDetailDTO>(
        `${base(workspaceId)}/${customerId}/status`,
        'PATCH',
        data,
        'Erro ao alterar o status do cliente',
      ),
    onSuccess: invalidate,
  })
}

export function useCreateCrmCustomerContract(
  workspaceId: string,
  customerId: string,
) {
  const invalidate = useInvalidate(workspaceId)
  return useMutation({
    mutationFn: (data: Partial<CreateCrmCustomerContractDTO>) =>
      apiFetchJson<CrmCustomerContractDTO>(
        `${base(workspaceId)}/${customerId}/contracts`,
        'POST',
        data,
        'Erro ao adicionar o contrato',
      ),
    onSuccess: invalidate,
  })
}

export function useUpdateCrmCustomerContract(
  workspaceId: string,
  customerId: string,
) {
  const invalidate = useInvalidate(workspaceId)
  return useMutation({
    mutationFn: ({
      contractId,
      data,
    }: {
      contractId: string
      data: UpdateCrmCustomerContractDTO
    }) =>
      apiFetchJson<CrmCustomerContractDTO>(
        `${base(workspaceId)}/${customerId}/contracts/${contractId}`,
        'PATCH',
        data,
        'Erro ao salvar o contrato',
      ),
    onSuccess: invalidate,
  })
}

export function useDeleteCrmCustomerContract(
  workspaceId: string,
  customerId: string,
) {
  const invalidate = useInvalidate(workspaceId)
  return useMutation({
    mutationFn: (contractId: string) =>
      apiFetchJson<{ deleted: true }>(
        `${base(workspaceId)}/${customerId}/contracts/${contractId}`,
        'DELETE',
        undefined,
        'Erro ao remover o contrato',
      ),
    onSuccess: invalidate,
  })
}
