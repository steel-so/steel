'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  AiMemoryDTO,
  AiMemoryListDTO,
  AiMemoryScopeDTO,
} from '@/types/ai-memory'
import { apiFetch } from './_fetch'

const base = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/ai/memories`
const JSON_HEADERS = { 'Content-Type': 'application/json' }

export const AI_MEMORY_KEY = (workspaceId: string) =>
  ['steel-ai', workspaceId, 'memories'] as const

export function useAiMemories(
  workspaceId: string,
  q = '',
  agentId?: string,
) {
  const query = q.trim()
  const params = new URLSearchParams()
  if (query) params.set('q', query)
  if (agentId) params.set('agentId', agentId)
  const qs = params.toString()
  return useQuery({
    queryKey: [...AI_MEMORY_KEY(workspaceId), query, agentId ?? null],
    queryFn: () =>
      apiFetch<AiMemoryListDTO>(
        qs ? `${base(workspaceId)}?${qs}` : base(workspaceId),
        undefined,
        'Erro ao carregar a memória',
      ),
    placeholderData: (previous) => previous,
  })
}

export function useCreateAiMemory(workspaceId: string, agentId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      scope: AiMemoryScopeDTO
      content: string
      alwaysUse?: boolean
    }) =>
      apiFetch<AiMemoryDTO>(
        base(workspaceId),
        {
          method: 'POST',
          headers: JSON_HEADERS,
          body: JSON.stringify(agentId ? { ...input, agentId } : input),
        },
        'Erro ao salvar na memória',
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: AI_MEMORY_KEY(workspaceId) }),
  })
}

export function useUpdateAiMemory(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      ...patch
    }: {
      id: string
      content?: string
      alwaysUse?: boolean
    }) =>
      apiFetch<AiMemoryDTO>(
        `${base(workspaceId)}/${id}`,
        {
          method: 'PATCH',
          headers: JSON_HEADERS,
          body: JSON.stringify(patch),
        },
        'Erro ao salvar a memória',
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: AI_MEMORY_KEY(workspaceId) }),
  })
}

/** Also the "Desfazer" of the chat's "Memória salva" chip. */
export function useDeleteAiMemory(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ id: string }>(
        `${base(workspaceId)}/${id}`,
        { method: 'DELETE' },
        'Erro ao apagar da memória',
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: AI_MEMORY_KEY(workspaceId) }),
  })
}
