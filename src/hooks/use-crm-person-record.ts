import { useQuery } from '@tanstack/react-query'
import type { CrmEmailMessageDTO } from '@/types/crm-email-sync'
import type { CrmNoteDTO } from '@/types/crm-note'
import type { CrmOpportunityDTO } from '@/types/crm-opportunity'
import type { CrmPersonDTO } from '@/types/crm-person'
import type { CrmTaskDTO } from '@/types/crm-task'
import { apiFetch } from './_fetch'

const crm = (workspaceId: string, path: string) =>
  `/api/workspaces/${workspaceId}/crm/${path}`

/** Everything the contact record page shows, one query per linked list. */
export function useCrmPersonRecord(workspaceId: string, personId: string) {
  const enabled = !!workspaceId && !!personId
  const person = useQuery({
    queryKey: ['crm-person-record', workspaceId, personId],
    queryFn: () =>
      apiFetch<CrmPersonDTO>(
        crm(workspaceId, `people/${personId}`),
        undefined,
        'Erro ao buscar o contato',
      ),
    enabled,
  })
  const opportunities = useQuery({
    queryKey: ['crm-person-record-opportunities', workspaceId, personId],
    queryFn: async () => {
      const all = await apiFetch<CrmOpportunityDTO[]>(
        crm(workspaceId, 'opportunities'),
        undefined,
        'Erro ao buscar oportunidades',
      )
      return all.filter((item) => item.pointOfContactId === personId)
    },
    enabled,
  })
  const tasks = useQuery({
    queryKey: ['crm-person-record-tasks', workspaceId, personId],
    queryFn: () =>
      apiFetch<CrmTaskDTO[]>(
        crm(workspaceId, `tasks?personId=${personId}`),
        undefined,
        'Erro ao buscar tarefas',
      ),
    enabled,
  })
  const notes = useQuery({
    queryKey: ['crm-person-record-notes', workspaceId, personId],
    queryFn: () =>
      apiFetch<CrmNoteDTO[]>(
        crm(workspaceId, `notes?personId=${personId}`),
        undefined,
        'Erro ao buscar notas',
      ),
    enabled,
  })
  const emails = useQuery({
    queryKey: ['crm-person-record-emails', workspaceId, personId],
    queryFn: () =>
      apiFetch<CrmEmailMessageDTO[]>(
        crm(workspaceId, `email-messages?personId=${personId}`),
        undefined,
        'Erro ao buscar e-mails',
      ),
    enabled,
  })
  return { person, opportunities, tasks, notes, emails }
}
