import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { JSONContent } from '@tiptap/react'
import type { CrmStickyNoteDTO } from '@/types/crm-sticky-note'
import type { StickyColorDTO } from '@/types/sticky-note'
import { apiFetch, apiSend } from './_fetch'

const key = (workspaceId: string) => ['crm-sticky-notes', workspaceId] as const
const base = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/sticky-notes`

export function useCrmStickyNotes(workspaceId: string) {
  return useQuery({
    queryKey: key(workspaceId),
    queryFn: () =>
      apiFetch<CrmStickyNoteDTO[]>(
        base(workspaceId),
        undefined,
        'Erro ao buscar as notas adesivas',
      ),
    enabled: !!workspaceId,
    staleTime: 30 * 1000,
  })
}

export function useCreateCrmStickyNote(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (color?: StickyColorDTO) =>
      apiFetch<CrmStickyNoteDTO>(
        base(workspaceId),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(color ? { color } : {}),
        },
        'Erro ao criar a nota adesiva',
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key(workspaceId) })
    },
  })
}

export function useUpdateCrmStickyNote(workspaceId: string, stickyId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: { content?: JSONContent; color?: StickyColorDTO }) =>
      apiFetch<CrmStickyNoteDTO>(
        `${base(workspaceId)}/${stickyId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        },
        'Erro ao atualizar a nota adesiva',
      ),
    onSuccess: (updated) => {
      queryClient.setQueryData<CrmStickyNoteDTO[]>(key(workspaceId), (old) =>
        old?.map((note) => (note.id === updated.id ? updated : note)),
      )
    },
  })
}

export function useDeleteCrmStickyNote(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (stickyId: string) =>
      apiSend(
        `${base(workspaceId)}/${stickyId}`,
        { method: 'DELETE' },
        'Erro ao excluir a nota adesiva',
      ),
    onSuccess: (_data, stickyId) => {
      queryClient.setQueryData<CrmStickyNoteDTO[]>(key(workspaceId), (old) =>
        old?.filter((note) => note.id !== stickyId),
      )
    },
  })
}
