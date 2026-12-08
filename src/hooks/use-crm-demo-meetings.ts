import { useCallback, useEffect, useState } from 'react'
import type { CrmCalendarEventDTO } from '@/types/crm-email-sync'

type ApiResponse<T> = { success: boolean; data?: T; message?: string }
type MutationResult<T = unknown> = { ok: boolean; message?: string; data?: T }

export type DemoMeetingTarget = { opportunityId?: string; leadId?: string }

const base = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/demo-meetings`

/** Demo meetings of an opportunity or a lead. */
export function useCrmDemoMeetings(
  workspaceId: string,
  target: DemoMeetingTarget,
) {
  const [items, setItems] = useState<CrmCalendarEventDTO[]>([])
  const [isLoading, setIsLoading] = useState(true)

  const refetch = useCallback(async () => {
    const params = new URLSearchParams()
    if (target.opportunityId) params.set('opportunityId', target.opportunityId)
    if (target.leadId) params.set('leadId', target.leadId)
    setIsLoading(true)
    try {
      const res = await fetch(`${base(workspaceId)}?${params}`)
      const json = (await res.json()) as ApiResponse<CrmCalendarEventDTO[]>
      setItems(res.ok && json.success && json.data ? json.data : [])
    } catch {
      setItems([])
    } finally {
      setIsLoading(false)
    }
  }, [workspaceId, target.opportunityId, target.leadId])

  useEffect(() => {
    refetch()
  }, [refetch])

  return { items, isLoading, refetch }
}

async function send<T>(
  url: string,
  method: 'POST' | 'PATCH',
  body: unknown,
): Promise<MutationResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const json = (await res.json().catch(() => ({}))) as ApiResponse<T>
    return {
      ok: res.ok && json.success,
      message: json.message,
      data: json.data,
    }
  } catch {
    return { ok: false, message: 'Falha de conexão. Tente novamente.' }
  }
}

export type ScheduleDemoInput = {
  startsAt: Date
  format: 'IN_PERSON' | 'ONLINE'
  location?: string
  attendees: string[]
  ownerId?: string
}

export function scheduleCrmDemoMeeting(
  workspaceId: string,
  opportunityId: string,
  input: ScheduleDemoInput,
) {
  return send<{
    meeting: CrmCalendarEventDTO
    leadSync: 'NOT_APPLICABLE' | 'SYNCED' | 'FAILED'
  }>(
    `/api/workspaces/${workspaceId}/crm/opportunities/${opportunityId}/demo-meetings`,
    'POST',
    { ...input, startsAt: input.startsAt.toISOString() },
  )
}

export function rescheduleCrmDemoMeeting(
  workspaceId: string,
  eventId: string,
  startsAt: Date,
) {
  return send(`${base(workspaceId)}/${eventId}`, 'PATCH', {
    action: 'reschedule',
    startsAt: startsAt.toISOString(),
  })
}

export function cancelCrmDemoMeeting(workspaceId: string, eventId: string) {
  return send(`${base(workspaceId)}/${eventId}`, 'PATCH', { action: 'cancel' })
}

export function completeCrmDemoMeeting(workspaceId: string, eventId: string) {
  return send(`${base(workspaceId)}/${eventId}`, 'PATCH', {
    action: 'complete',
  })
}
