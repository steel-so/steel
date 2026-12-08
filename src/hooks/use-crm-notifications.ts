import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  UpdateCrmNotificationLimitsDTO,
  UpdateCrmNotificationPreferencesDTO,
} from '@/src/schemas/crm-notification.schema'
import type {
  CrmNotificationLimitsDTO,
  CrmNotificationPreferenceDTO,
} from '@/types/crm-notification'
import { apiFetch } from './_fetch'

const preferencesKey = (workspaceId: string) =>
  ['crm-notification-preferences', workspaceId] as const
const limitsKey = (workspaceId: string) =>
  ['crm-notification-limits', workspaceId] as const

const preferencesUrl = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/notification-preferences`
const limitsUrl = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/notification-settings`

/** The user's channel choice for each CRM notification kind. */
export function useCrmNotificationPreferences(workspaceId: string) {
  return useQuery({
    queryKey: preferencesKey(workspaceId),
    queryFn: () =>
      apiFetch<CrmNotificationPreferenceDTO[]>(
        preferencesUrl(workspaceId),
        undefined,
        'Erro ao carregar as preferências de notificação do CRM',
      ),
    enabled: Boolean(workspaceId),
  })
}

/** Saves one or more kinds; the response is the full updated list. */
export function useUpdateCrmNotificationPreferences(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (dto: UpdateCrmNotificationPreferencesDTO) =>
      apiFetch<CrmNotificationPreferenceDTO[]>(
        preferencesUrl(workspaceId),
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(dto),
        },
        'Erro ao salvar as preferências de notificação do CRM',
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(preferencesKey(workspaceId), data)
    },
  })
}

/** Manager limits of the CRM notifications (defaults until first save). */
export function useCrmNotificationLimits(workspaceId: string) {
  return useQuery({
    queryKey: limitsKey(workspaceId),
    queryFn: () =>
      apiFetch<CrmNotificationLimitsDTO>(
        limitsUrl(workspaceId),
        undefined,
        'Erro ao carregar os limites de notificação do CRM',
      ),
    enabled: Boolean(workspaceId),
  })
}

export function useUpdateCrmNotificationLimits(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (dto: UpdateCrmNotificationLimitsDTO) =>
      apiFetch<CrmNotificationLimitsDTO>(
        limitsUrl(workspaceId),
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(dto),
        },
        'Erro ao salvar os limites de notificação do CRM',
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(limitsKey(workspaceId), data)
      // Mandatory/disabled flags change what each user sees.
      void queryClient.invalidateQueries({
        queryKey: preferencesKey(workspaceId),
      })
    },
  })
}
