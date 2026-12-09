import { useQuery } from '@tanstack/react-query'
import type {
  CrmLeadContactAttemptDTO,
  CrmLeadDTO,
  CrmLeadMeetingDTO,
} from '@/types/crm-lead'
import type { CrmTaskDTO } from '@/types/crm-task'
import { apiFetch } from './_fetch'

const lead = (workspaceId: string, leadId: string, path = '') =>
  `/api/workspaces/${workspaceId}/crm/leads/${leadId}${path}`

/** The lead itself plus its contact attempts and meetings (links: see `useCrmLeadLinks`). */
export function useCrmLeadRecord(workspaceId: string, leadId: string) {
  const enabled = !!workspaceId && !!leadId
  const record = useQuery({
    queryKey: ['crm-lead-record', workspaceId, leadId],
    queryFn: () =>
      apiFetch<CrmLeadDTO>(
        lead(workspaceId, leadId),
        undefined,
        'Erro ao buscar o lead',
      ),
    enabled,
  })
  const attempts = useQuery({
    queryKey: ['crm-lead-record-attempts', workspaceId, leadId],
    queryFn: () =>
      apiFetch<CrmLeadContactAttemptDTO[]>(
        lead(workspaceId, leadId, '/contact-attempts'),
        undefined,
        'Erro ao buscar tentativas de contato',
      ),
    enabled,
  })
  const meetings = useQuery({
    queryKey: ['crm-lead-record-meetings', workspaceId, leadId],
    queryFn: () =>
      apiFetch<CrmLeadMeetingDTO[]>(
        lead(workspaceId, leadId, '/meetings'),
        undefined,
        'Erro ao buscar reuniões',
      ),
    enabled,
  })
  const tasks = useQuery({
    queryKey: ['crm-lead-record-tasks', workspaceId, leadId],
    queryFn: () =>
      apiFetch<CrmTaskDTO[]>(
        `/api/workspaces/${workspaceId}/crm/tasks?leadId=${leadId}`,
        undefined,
        'Erro ao buscar tarefas',
      ),
    enabled,
  })
  return { record, attempts, meetings, tasks }
}
