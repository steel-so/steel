import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { CrmLeadDTO, CrmLeadStageEventDTO } from '@/types/crm-lead'
import { apiFetch } from './_fetch'

const base = (workspaceId: string, leadId: string) =>
  `/api/workspaces/${workspaceId}/crm/leads/${leadId}`

const stageEventsKey = (workspaceId: string, leadId: string) =>
  ['crm-lead-stage-events', workspaceId, leadId] as const

/** Histórico de etapas do lead (manuais e automáticas, mais recente primeiro). */
export function useCrmLeadStageEvents(workspaceId: string, leadId: string) {
  return useQuery({
    queryKey: stageEventsKey(workspaceId, leadId),
    queryFn: () =>
      apiFetch<CrmLeadStageEventDTO[]>(
        `${base(workspaceId, leadId)}/stage-events`,
        undefined,
        'Erro ao carregar o histórico de etapas',
      ),
    enabled: !!workspaceId && !!leadId,
  })
}

/** Move o lead para qualquer etapa (movimento manual). */
export function useMoveCrmLeadStage(workspaceId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: { leadId: string; stage: string; reason?: string }) =>
      apiFetch<CrmLeadDTO>(
        `${base(workspaceId, input.leadId)}/stage`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stage: input.stage, reason: input.reason }),
        },
        'Erro ao mover o lead de etapa',
      ),
    onSuccess: (_lead, input) => {
      queryClient.invalidateQueries({
        queryKey: stageEventsKey(workspaceId, input.leadId),
      })
    },
  })
}

/** Desfaz uma mudança de etapa do histórico. */
export function useRevertCrmLeadStageEvent(workspaceId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: { leadId: string; eventId: string }) =>
      apiFetch<CrmLeadDTO>(
        `${base(workspaceId, input.leadId)}/stage-events/${input.eventId}/revert`,
        { method: 'POST' },
        'Erro ao desfazer a mudança de etapa',
      ),
    onSuccess: (_lead, input) => {
      queryClient.invalidateQueries({
        queryKey: stageEventsKey(workspaceId, input.leadId),
      })
    },
  })
}
