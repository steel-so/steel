import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  CrmWorkflowDefinition,
  CrmWorkflowDefinitionDiff,
  CrmWorkflowDTO,
  CrmWorkflowRunDTO,
  CrmWorkflowVersionDTO,
  ListCrmWorkflowRunsQuery,
} from '@/src/schemas/crm-workflow.schema'
import { apiFetch, apiSend } from './_fetch'

function workflowsKey(workspaceId: string) {
  return ['crm-workflows', workspaceId] as const
}

function workflowKey(workspaceId: string, workflowId: string) {
  return ['crm-workflow', workspaceId, workflowId] as const
}

function workflowDraftKey(workspaceId: string, workflowId: string) {
  return ['crm-workflow-draft', workspaceId, workflowId] as const
}

function workflowRunsKey(workspaceId: string, workflowId: string) {
  return ['crm-workflow-runs', workspaceId, workflowId] as const
}

export function useCrmWorkflows(workspaceId: string) {
  return useQuery({
    queryKey: workflowsKey(workspaceId),
    queryFn: () =>
      apiFetch<CrmWorkflowDTO[]>(
        `/api/workspaces/${workspaceId}/crm/workflows`,
        undefined,
        'Erro ao buscar workflows',
      ),
    enabled: !!workspaceId,
    staleTime: 30 * 1000,
  })
}

export function useCrmWorkflow(workspaceId: string, workflowId: string | null) {
  return useQuery({
    queryKey: workflowKey(workspaceId, workflowId ?? ''),
    queryFn: () =>
      apiFetch<CrmWorkflowDTO>(
        `/api/workspaces/${workspaceId}/crm/workflows/${workflowId}`,
        undefined,
        'Workflow não encontrado.',
      ),
    enabled: !!workspaceId && !!workflowId,
  })
}

/** Draft editável (o que o canvas exibe/edita) — separado da versão ACTIVE. */
export function useCrmWorkflowDraft(
  workspaceId: string,
  workflowId: string | null,
) {
  return useQuery({
    queryKey: workflowDraftKey(workspaceId, workflowId ?? ''),
    queryFn: () =>
      apiFetch<CrmWorkflowVersionDTO>(
        `/api/workspaces/${workspaceId}/crm/workflows/${workflowId}/draft`,
        undefined,
        'Draft não encontrado.',
      ),
    enabled: !!workspaceId && !!workflowId,
  })
}

export function useCreateCrmWorkflow(workspaceId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (data: { name: string; description?: string }) =>
      apiFetch<CrmWorkflowDTO>(
        `/api/workspaces/${workspaceId}/crm/workflows`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        },
        'Erro ao criar workflow',
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: workflowsKey(workspaceId) })
    },
  })
}

export function useDeleteCrmWorkflow(workspaceId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (workflowId: string) =>
      apiSend(
        `/api/workspaces/${workspaceId}/crm/workflows/${workflowId}`,
        { method: 'DELETE' },
        'Erro ao remover workflow',
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: workflowsKey(workspaceId) })
    },
  })
}

export function useSetCrmWorkflowActive(workspaceId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      workflowId,
      active,
    }: {
      workflowId: string
      active: boolean
    }) =>
      apiFetch<CrmWorkflowDTO>(
        `/api/workspaces/${workspaceId}/crm/workflows/${workflowId}/${active ? 'activate' : 'deactivate'}`,
        { method: 'POST' },
        'Erro ao atualizar status do workflow',
      ),
    onSuccess: (_data, { workflowId }) => {
      queryClient.invalidateQueries({ queryKey: workflowsKey(workspaceId) })
      queryClient.invalidateQueries({
        queryKey: workflowKey(workspaceId, workflowId),
      })
      queryClient.invalidateQueries({
        queryKey: workflowDraftKey(workspaceId, workflowId),
      })
    },
  })
}

export function useDiscardCrmWorkflowDraft(workspaceId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (workflowId: string) =>
      apiFetch<CrmWorkflowVersionDTO>(
        `/api/workspaces/${workspaceId}/crm/workflows/${workflowId}/discard`,
        { method: 'POST' },
        'Erro ao descartar alterações',
      ),
    onSuccess: (_data, workflowId) => {
      queryClient.invalidateQueries({
        queryKey: workflowDraftKey(workspaceId, workflowId),
      })
    },
  })
}

/** Autosave do editor: persiste o `definition` completo a cada alteração no canvas. */
export function useUpdateCrmWorkflowDraft(workspaceId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      workflowId,
      definition,
    }: {
      workflowId: string
      definition: CrmWorkflowDefinition
    }) =>
      apiFetch<CrmWorkflowVersionDTO>(
        `/api/workspaces/${workspaceId}/crm/workflows/${workflowId}/draft`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ definition }),
        },
        'Erro ao salvar workflow',
      ),
    onSuccess: (_data, { workflowId }) => {
      queryClient.invalidateQueries({
        queryKey: workflowDraftKey(workspaceId, workflowId),
      })
    },
  })
}

export function useTriggerCrmWorkflow(workspaceId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      workflowId,
      test = false,
      payload = {},
    }: {
      workflowId: string
      test?: boolean
      payload?: Record<string, unknown>
    }) =>
      apiFetch<CrmWorkflowRunDTO>(
        `/api/workspaces/${workspaceId}/crm/workflows/${workflowId}/trigger`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ test, payload }),
        },
        'Erro ao executar workflow',
      ),
    onSuccess: (_data, { workflowId }) => {
      queryClient.invalidateQueries({ queryKey: workflowsKey(workspaceId) })
      queryClient.invalidateQueries({
        queryKey: workflowRunsKey(workspaceId, workflowId),
      })
    },
  })
}

export function useResumeCrmWorkflowRun(workspaceId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      workflowId,
      runId,
      payload,
    }: {
      workflowId: string
      runId: string
      payload: Record<string, unknown>
    }) =>
      apiFetch<CrmWorkflowRunDTO>(
        `/api/workspaces/${workspaceId}/crm/workflows/${workflowId}/runs/${runId}/resume`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ payload }),
        },
        'Erro ao retomar o workflow',
      ),
    onSuccess: (_data, { workflowId }) => {
      queryClient.invalidateQueries({
        queryKey: workflowRunsKey(workspaceId, workflowId),
      })
    },
  })
}

export type CrmWorkflowRunFilters = Partial<
  Pick<ListCrmWorkflowRunsQuery, 'status' | 'entityType' | 'entityId' | 'limit'>
> & { from?: string; to?: string }

function runsQuery(filters: CrmWorkflowRunFilters): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, String(value))
  }
  const text = params.toString()
  return text ? `?${text}` : ''
}

export function useCrmWorkflowRuns(
  workspaceId: string,
  workflowId: string | null,
  filters: CrmWorkflowRunFilters = {},
) {
  return useQuery({
    queryKey: [...workflowRunsKey(workspaceId, workflowId ?? ''), filters],
    queryFn: () =>
      apiFetch<CrmWorkflowRunDTO[]>(
        `/api/workspaces/${workspaceId}/crm/workflows/${workflowId}/runs${runsQuery(filters)}`,
        undefined,
        'Erro ao buscar execuções do workflow',
      ),
    enabled: !!workspaceId && !!workflowId,
    staleTime: 15 * 1000,
  })
}

export function useCrmWorkflowRun(
  workspaceId: string,
  workflowId: string | null,
  runId: string | null,
) {
  return useQuery({
    queryKey: ['crm-workflow-run', workspaceId, workflowId, runId],
    queryFn: () =>
      apiFetch<CrmWorkflowRunDTO>(
        `/api/workspaces/${workspaceId}/crm/workflows/${workflowId}/runs/${runId}`,
        undefined,
        'Execução não encontrada.',
      ),
    enabled: !!workspaceId && !!workflowId && !!runId,
    refetchInterval: (query) =>
      query.state.data?.status === 'RUNNING' ||
      query.state.data?.status === 'PENDING'
        ? 2000
        : false,
  })
}

export type CrmWorkflowLifecycleAction =
  | { action: 'activate'; changeNote?: string }
  | { action: 'pause'; inFlight: 'KEEP' | 'HOLD' }
  | { action: 'resume' }
  | { action: 'cancel'; reason?: string }
  | { action: 'duplicate'; name?: string }
  | { action: 'archive'; archived: boolean }

/** Activate, pause, resume, cancel, duplicate and archive an automation. */
export function useCrmWorkflowLifecycle(workspaceId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      workflowId,
      ...command
    }: { workflowId: string } & CrmWorkflowLifecycleAction) => {
      const { action, ...body } = command
      return apiFetch<CrmWorkflowDTO>(
        `/api/workspaces/${workspaceId}/crm/workflows/${workflowId}/${action}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
        'Erro ao atualizar a automação',
      )
    },
    onSuccess: (_data, { workflowId }) => {
      queryClient.invalidateQueries({ queryKey: workflowsKey(workspaceId) })
      queryClient.invalidateQueries({
        queryKey: workflowKey(workspaceId, workflowId),
      })
      queryClient.invalidateQueries({
        queryKey: workflowDraftKey(workspaceId, workflowId),
      })
      queryClient.invalidateQueries({
        queryKey: workflowVersionsKey(workspaceId, workflowId),
      })
    },
  })
}

function workflowVersionsKey(workspaceId: string, workflowId: string) {
  return ['crm-workflow-versions', workspaceId, workflowId] as const
}

export function useCrmWorkflowVersions(
  workspaceId: string,
  workflowId: string | null,
) {
  return useQuery({
    queryKey: workflowVersionsKey(workspaceId, workflowId ?? ''),
    queryFn: () =>
      apiFetch<CrmWorkflowVersionDTO[]>(
        `/api/workspaces/${workspaceId}/crm/workflows/${workflowId}/versions`,
        undefined,
        'Erro ao buscar as versões',
      ),
    enabled: !!workspaceId && !!workflowId,
  })
}

export function useCrmWorkflowVersionDiff(
  workspaceId: string,
  workflowId: string | null,
  fromId: string | null,
  toId: string | null,
) {
  return useQuery({
    queryKey: ['crm-workflow-diff', workspaceId, workflowId, fromId, toId],
    queryFn: () =>
      apiFetch<CrmWorkflowDefinitionDiff>(
        `/api/workspaces/${workspaceId}/crm/workflows/${workflowId}/versions/diff?from=${fromId}&to=${toId}`,
        undefined,
        'Erro ao comparar as versões',
      ),
    enabled: !!workspaceId && !!workflowId && !!fromId && !!toId,
  })
}

export function useRestoreCrmWorkflowVersion(workspaceId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      workflowId,
      versionId,
    }: {
      workflowId: string
      versionId: string
    }) =>
      apiFetch<CrmWorkflowVersionDTO>(
        `/api/workspaces/${workspaceId}/crm/workflows/${workflowId}/versions/${versionId}/restore`,
        { method: 'POST' },
        'Erro ao restaurar a versão',
      ),
    onSuccess: (_data, { workflowId }) => {
      queryClient.invalidateQueries({
        queryKey: workflowDraftKey(workspaceId, workflowId),
      })
      queryClient.invalidateQueries({
        queryKey: workflowVersionsKey(workspaceId, workflowId),
      })
    },
  })
}

export function useRerunCrmWorkflowRun(workspaceId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      workflowId,
      runId,
    }: {
      workflowId: string
      runId: string
    }) =>
      apiFetch<CrmWorkflowRunDTO>(
        `/api/workspaces/${workspaceId}/crm/workflows/${workflowId}/runs/${runId}/rerun`,
        { method: 'POST' },
        'Erro ao reexecutar',
      ),
    onSuccess: (_data, { workflowId, runId }) => {
      queryClient.invalidateQueries({
        queryKey: workflowRunsKey(workspaceId, workflowId),
      })
      queryClient.invalidateQueries({
        queryKey: ['crm-workflow-run', workspaceId, workflowId, runId],
      })
      queryClient.invalidateQueries({ queryKey: workflowsKey(workspaceId) })
    },
  })
}
