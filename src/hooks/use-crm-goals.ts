'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { GoalMetricKey } from '@/src/lib/crm-goals/metrics'
import type { GoalPeriodicity } from '@/src/lib/crm-goals/period'
import type {
  CreateCrmGoalDTO,
  UpdateCrmGoalDTO,
} from '@/src/schemas/crm-goal.schema'
import type {
  CrmGoalHistoryDTO,
  CrmGoalProgressDTO,
  CrmGoalRankingDTO,
  CrmGoalTeamOptionDTO,
} from '@/types/crm-goal'
import { apiFetch, apiFetchJson, apiSend } from './_fetch'

/** Commercial goals (CRM > Metas). */

const base = (ws: string) => `/api/workspaces/${ws}/crm/goals`

export type GoalView = 'all' | 'mine' | 'team'

export const crmGoalKeys = {
  all: (ws: string) => ['crm-goals', ws] as const,
  list: (ws: string, view: GoalView) =>
    ['crm-goals', ws, 'list', view] as const,
  teams: (ws: string) => ['crm-goals', ws, 'teams'] as const,
  members: (ws: string) => ['crm-goals', ws, 'members'] as const,
  history: (ws: string, goalId: string | null) =>
    ['crm-goals', ws, 'history', goalId] as const,
  ranking: (ws: string, metric: GoalMetricKey, periodicity: GoalPeriodicity) =>
    ['crm-goals', ws, 'ranking', metric, periodicity] as const,
}

export function useCrmGoals(workspaceId: string, view: GoalView = 'all') {
  return useQuery({
    queryKey: crmGoalKeys.list(workspaceId, view),
    queryFn: () =>
      apiFetch<CrmGoalProgressDTO[]>(
        `${base(workspaceId)}?view=${view}`,
        undefined,
        'Erro ao carregar as metas',
      ),
    enabled: !!workspaceId,
    staleTime: 30 * 1000,
  })
}

export function useCrmGoalTeams(workspaceId: string) {
  return useQuery({
    queryKey: crmGoalKeys.teams(workspaceId),
    queryFn: () =>
      apiFetch<CrmGoalTeamOptionDTO[]>(
        `${base(workspaceId)}/teams`,
        undefined,
        'Erro ao carregar as equipes',
      ),
    enabled: !!workspaceId,
    staleTime: 60 * 1000,
  })
}

export interface CrmGoalMemberOption {
  id: string
  name: string
}

export function useCrmGoalMembers(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: crmGoalKeys.members(workspaceId),
    queryFn: () =>
      apiFetch<CrmGoalMemberOption[]>(
        `/api/workspaces/${workspaceId}/crm/members`,
        undefined,
        'Erro ao carregar os membros',
      ),
    enabled: !!workspaceId && enabled,
    staleTime: 60 * 1000,
  })
}

export function useCrmGoalHistory(workspaceId: string, goalId: string | null) {
  return useQuery({
    queryKey: crmGoalKeys.history(workspaceId, goalId),
    queryFn: () =>
      apiFetch<CrmGoalHistoryDTO>(
        `${base(workspaceId)}/history${goalId ? `?goalId=${goalId}` : ''}`,
        undefined,
        'Erro ao carregar o histórico',
      ),
    enabled: !!workspaceId,
  })
}

export function useCrmGoalRanking(
  workspaceId: string,
  metric: GoalMetricKey,
  periodicity: GoalPeriodicity,
) {
  return useQuery({
    queryKey: crmGoalKeys.ranking(workspaceId, metric, periodicity),
    queryFn: () =>
      apiFetch<CrmGoalRankingDTO>(
        `${base(workspaceId)}/ranking?metric=${metric}&periodicity=${periodicity}`,
        undefined,
        'Erro ao carregar o ranking',
      ),
    enabled: !!workspaceId,
  })
}

export function useCreateCrmGoal(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateCrmGoalDTO) =>
      apiFetchJson<CrmGoalProgressDTO>(
        base(workspaceId),
        'POST',
        data,
        'Erro ao criar a meta',
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: crmGoalKeys.all(workspaceId) }),
  })
}

export function useUpdateCrmGoal(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...data }: UpdateCrmGoalDTO & { id: string }) =>
      apiFetchJson<CrmGoalProgressDTO>(
        `${base(workspaceId)}/${id}`,
        'PATCH',
        data,
        'Erro ao salvar a meta',
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: crmGoalKeys.all(workspaceId) }),
  })
}

export function useDeleteCrmGoal(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      apiSend(
        `${base(workspaceId)}/${id}`,
        { method: 'DELETE' },
        'Erro ao excluir a meta',
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: crmGoalKeys.all(workspaceId) }),
  })
}
