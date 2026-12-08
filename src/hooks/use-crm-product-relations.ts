'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  CreateCrmProductRelationDTO,
  CrmProductRelationDTO,
  UpdateCrmProductRelationDTO,
} from '@/src/schemas/crm-product-relation.schema'
import { apiFetch, apiFetchJson } from './_fetch'

/** Manager-defined product relations (CRM > Produtos). */

const base = (workspaceId: string, productId: string) =>
  `/api/workspaces/${workspaceId}/crm/products/${productId}/relations`

export const crmProductRelationKeys = {
  list: (workspaceId: string, productId: string) =>
    ['crm-product-relations', workspaceId, productId] as const,
}

export function useCrmProductRelations(workspaceId: string, productId: string) {
  return useQuery({
    queryKey: crmProductRelationKeys.list(workspaceId, productId),
    queryFn: () =>
      apiFetch<CrmProductRelationDTO[]>(
        base(workspaceId, productId),
        undefined,
        'Erro ao buscar as relações do produto',
      ),
    enabled: !!workspaceId && !!productId,
  })
}

function useInvalidate(workspaceId: string, productId: string) {
  const queryClient = useQueryClient()
  return () =>
    queryClient.invalidateQueries({
      queryKey: crmProductRelationKeys.list(workspaceId, productId),
    })
}

export function useCreateCrmProductRelation(
  workspaceId: string,
  productId: string,
) {
  const invalidate = useInvalidate(workspaceId, productId)
  return useMutation({
    mutationFn: (data: CreateCrmProductRelationDTO) =>
      apiFetchJson<CrmProductRelationDTO>(
        base(workspaceId, productId),
        'POST',
        data,
        'Erro ao criar a relação',
      ),
    onSuccess: invalidate,
  })
}

export function useUpdateCrmProductRelation(
  workspaceId: string,
  productId: string,
) {
  const invalidate = useInvalidate(workspaceId, productId)
  return useMutation({
    mutationFn: ({
      relationId,
      data,
    }: {
      relationId: string
      data: UpdateCrmProductRelationDTO
    }) =>
      apiFetchJson<CrmProductRelationDTO>(
        `${base(workspaceId, productId)}/${relationId}`,
        'PATCH',
        data,
        'Erro ao salvar a relação',
      ),
    onSuccess: invalidate,
  })
}

export function useDeleteCrmProductRelation(
  workspaceId: string,
  productId: string,
) {
  const invalidate = useInvalidate(workspaceId, productId)
  return useMutation({
    mutationFn: (relationId: string) =>
      apiFetchJson<{ deleted: true }>(
        `${base(workspaceId, productId)}/${relationId}`,
        'DELETE',
        undefined,
        'Erro ao remover a relação',
      ),
    onSuccess: invalidate,
  })
}
