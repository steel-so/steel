import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import type {
  CreateCrmCommunicationBlockDTO,
  ListCrmCommunicationBlocksDTO,
} from '@/src/schemas/crm-communication-block.schema'
import type {
  CrmCommunicationBlockCheckDTO,
  CrmCommunicationBlockDTO,
  CrmCommunicationBlockImportPreviewDTO,
  CrmCommunicationBlockListDTO,
} from '@/types/crm-communication-block'
import { apiFetch, apiFetchJson } from './_fetch'

export type CrmCommunicationBlockFilters = Partial<
  Pick<ListCrmCommunicationBlocksDTO, 'search' | 'kind' | 'reason' | 'source'>
> & { includeRemoved?: boolean; page?: number }

const base = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/communication-blocks`

export function crmCommunicationBlocksKey(workspaceId: string) {
  return ['crm-communication-blocks', workspaceId] as const
}

function queryString(filters: CrmCommunicationBlockFilters): string {
  const params = new URLSearchParams()
  if (filters.search) params.set('search', filters.search)
  if (filters.kind) params.set('kind', filters.kind)
  if (filters.reason) params.set('reason', filters.reason)
  if (filters.source) params.set('source', filters.source)
  if (filters.includeRemoved) params.set('includeRemoved', 'true')
  if (filters.page && filters.page > 1) {
    params.set('page', String(filters.page))
  }
  const text = params.toString()
  return text ? `?${text}` : ''
}

export function useCrmCommunicationBlocks(
  workspaceId: string,
  filters: CrmCommunicationBlockFilters = {},
) {
  return useQuery({
    queryKey: [...crmCommunicationBlocksKey(workspaceId), filters] as const,
    queryFn: () =>
      apiFetch<CrmCommunicationBlockListDTO>(
        `${base(workspaceId)}${queryString(filters)}`,
        undefined,
        'Erro ao carregar a lista de bloqueio',
      ),
    enabled: !!workspaceId,
    placeholderData: keepPreviousData,
  })
}

function useInvalidate(workspaceId: string) {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: crmCommunicationBlocksKey(workspaceId),
      }),
      queryClient.invalidateQueries({
        queryKey: ['crm-communication-block-check', workspaceId],
      }),
      // The campaign audience preview counts blocked contacts.
      queryClient.invalidateQueries({
        queryKey: ['crm-campaigns', workspaceId],
      }),
    ])
}

export function useCreateCrmCommunicationBlock(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId)
  return useMutation({
    mutationFn: (data: CreateCrmCommunicationBlockDTO) =>
      apiFetchJson<CrmCommunicationBlockDTO>(
        base(workspaceId),
        'POST',
        data,
        'Erro ao bloquear o contato',
      ),
    onSuccess: invalidate,
  })
}

export function useUnblockCrmCommunicationBlock(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId)
  return useMutation({
    mutationFn: (input: { id: string; reason: string }) =>
      apiFetchJson<CrmCommunicationBlockDTO>(
        `${base(workspaceId)}/${input.id}/unblock`,
        'POST',
        { reason: input.reason },
        'Erro ao desbloquear o contato',
      ),
    onSuccess: invalidate,
  })
}

export function useImportCrmCommunicationBlocks(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId)
  return useMutation({
    mutationFn: (input: { csv: string; dryRun: boolean }) =>
      apiFetchJson<
        CrmCommunicationBlockImportPreviewDTO & { created: number | null }
      >(
        `${base(workspaceId)}/import`,
        'POST',
        input,
        'Erro ao importar a lista de bloqueio',
      ),
    onSuccess: (_result, input) => {
      if (!input.dryRun) return invalidate()
    },
  })
}

export function crmCommunicationBlockExportUrl(workspaceId: string) {
  return `${base(workspaceId)}/export`
}

export type BlockCheckItem = {
  key: string
  email?: string | null
  phone?: string | null
}

/**
 * Blocked rows among `items` (badge "Bloqueado"): one request for the whole
 * visible page. Returns an object keyed by `item.key`; unblocked keys are
 * absent.
 */
export function useCrmCommunicationBlockCheck(
  workspaceId: string,
  items: BlockCheckItem[],
) {
  const relevant = items
    .filter((item) => item.email || item.phone)
    .slice(0, 200)
  return useQuery({
    queryKey: [
      'crm-communication-block-check',
      workspaceId,
      relevant.map((item) => `${item.key}|${item.email}|${item.phone}`),
    ] as const,
    queryFn: () =>
      apiFetchJson<Record<string, CrmCommunicationBlockCheckDTO>>(
        `${base(workspaceId)}/check`,
        'POST',
        { items: relevant },
        'Erro ao consultar a lista de bloqueio',
      ),
    enabled: !!workspaceId && relevant.length > 0,
    staleTime: 30 * 1000,
  })
}
