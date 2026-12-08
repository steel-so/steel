import { useCallback, useEffect, useState } from 'react'
import type { CrmTaskDTO } from '@/types/crm-task'

type ApiResponse<T> = { success: boolean; data?: T; message?: string }

export type FollowUpTarget = { leadId?: string; opportunityId?: string }

function tasksUrl(workspaceId: string): string {
  return `/api/workspaces/${workspaceId}/crm/tasks`
}

/** Follow-ups (and other tasks) linked to a lead or an opportunity. */
export function useCrmFollowUps(workspaceId: string, target: FollowUpTarget) {
  const [items, setItems] = useState<CrmTaskDTO[]>([])
  const [isLoading, setIsLoading] = useState(true)

  const refetch = useCallback(async () => {
    const params = new URLSearchParams()
    if (target.leadId) params.set('leadId', target.leadId)
    if (target.opportunityId) params.set('opportunityId', target.opportunityId)
    setIsLoading(true)
    try {
      const res = await fetch(`${tasksUrl(workspaceId)}?${params}`)
      const json = (await res.json()) as ApiResponse<CrmTaskDTO[]>
      const rows = res.ok && json.success && json.data ? json.data : []
      setItems(
        rows.filter(
          (task) => task.kind === 'FOLLOW_UP' || task.kind === 'MEETING',
        ),
      )
    } catch {
      setItems([])
    } finally {
      setIsLoading(false)
    }
  }, [workspaceId, target.leadId, target.opportunityId])

  useEffect(() => {
    refetch()
  }, [refetch])

  return { items, isLoading, refetch }
}

type MutationResult = { ok: boolean; message?: string }

async function send(url: string, init: RequestInit): Promise<MutationResult> {
  try {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...init,
    })
    const json = (await res.json().catch(() => ({}))) as ApiResponse<unknown>
    return { ok: res.ok && json.success, message: json.message }
  } catch {
    return { ok: false, message: 'Falha de conexão. Tente novamente.' }
  }
}

export function createCrmFollowUp(
  workspaceId: string,
  input: FollowUpTarget & {
    title: string
    dueDate: Date
    personId?: string
    companyId?: string
    assigneeId?: string
  },
) {
  return send(tasksUrl(workspaceId), {
    method: 'POST',
    body: JSON.stringify({
      ...input,
      dueDate: input.dueDate.toISOString(),
      kind: 'FOLLOW_UP',
    }),
  })
}

export function completeCrmFollowUp(workspaceId: string, taskId: string) {
  return send(`${tasksUrl(workspaceId)}/${taskId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'DONE' }),
  })
}
