import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { IntegrationView } from '@/src/lib/integrations/registry'
import type {
  ReconnectOutcomeDTO,
  SyncOutcomeDTO,
} from '@/src/services/integration-status.service'
import { apiFetch, apiFetchJson } from './_fetch'

/**
 * Ajustes > Integrações, status view: every integration of the workspace
 * with status, last sync and reconnect capability. Shares the
 * `['workspace-integrations', workspaceId]` prefix, so the existing mutations
 * of that page refresh it too.
 */

export const integrationStatusKey = (workspaceId: string) =>
  ['workspace-integrations', workspaceId, 'status'] as const

const base = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/integrations`

export function integrationKindSlug(kind: string): string {
  return kind.toLowerCase().replace(/_/g, '-')
}

export function useIntegrationStatuses(workspaceId: string) {
  return useQuery({
    queryKey: integrationStatusKey(workspaceId),
    queryFn: () =>
      apiFetch<IntegrationView[]>(
        `${base(workspaceId)}?view=status`,
        undefined,
        'Erro ao carregar o status das integrações',
      ),
    enabled: !!workspaceId,
  })
}

export function useIntegrationStatusMutations(workspaceId: string) {
  const queryClient = useQueryClient()
  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: ['workspace-integrations', workspaceId],
    })
  const url = (view: IntegrationView, action: 'reconnect' | 'sync') =>
    `${base(workspaceId)}/${integrationKindSlug(view.kind)}/${view.id}/${action}`

  const reconnect = useMutation({
    mutationFn: (view: IntegrationView) =>
      apiFetchJson<ReconnectOutcomeDTO>(
        url(view, 'reconnect'),
        'POST',
        undefined,
        'Erro ao reconectar a integração',
      ),
    onSuccess: refresh,
  })
  const sync = useMutation({
    mutationFn: (view: IntegrationView) =>
      apiFetchJson<SyncOutcomeDTO>(
        url(view, 'sync'),
        'POST',
        undefined,
        'Erro ao sincronizar a integração',
      ),
    onSuccess: refresh,
  })
  return { reconnect, sync }
}
