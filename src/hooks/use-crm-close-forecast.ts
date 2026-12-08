import { useCallback, useEffect, useState } from 'react'
import type { CloseDatePolicy } from '@/src/lib/crm-close-forecast'
import type { CrmOpportunityCloseForecastDTO } from '@/src/schemas/crm-close-date-policy.schema'

type ApiResponse<T> = { success: boolean; data?: T; message?: string }
type MutationResult = { ok: boolean; message?: string }

const base = (workspaceId: string) => `/api/workspaces/${workspaceId}/crm`

async function patch(url: string, body: unknown): Promise<MutationResult> {
  try {
    const res = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const json = (await res.json().catch(() => ({}))) as ApiResponse<unknown>
    return { ok: res.ok && json.success, message: json.message }
  } catch {
    return { ok: false, message: 'Falha de conexão. Tente novamente.' }
  }
}

/** Expected close date, probability and weighted value of one opportunity. */
export function useCrmOpportunityCloseForecast(
  workspaceId: string,
  opportunityId: string,
) {
  const [data, setData] = useState<CrmOpportunityCloseForecastDTO | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const refetch = useCallback(async () => {
    setIsLoading(true)
    try {
      const res = await fetch(
        `${base(workspaceId)}/opportunities/${opportunityId}/close-forecast`,
      )
      const json =
        (await res.json()) as ApiResponse<CrmOpportunityCloseForecastDTO>
      setData(res.ok && json.success && json.data ? json.data : null)
    } catch {
      setData(null)
    } finally {
      setIsLoading(false)
    }
  }, [workspaceId, opportunityId])

  useEffect(() => {
    refetch()
  }, [refetch])

  return { data, isLoading, refetch }
}

/** `null` clears the date. */
export function setCrmOpportunityCloseDate(
  workspaceId: string,
  opportunityId: string,
  closeDate: Date | null,
) {
  return patch(`${base(workspaceId)}/opportunities/${opportunityId}`, {
    closeDate: closeDate ? closeDate.toISOString() : null,
  })
}

export function useCrmCloseDatePolicy(workspaceId: string) {
  const [policy, setPolicy] = useState<CloseDatePolicy | null>(null)

  const refetch = useCallback(async () => {
    try {
      const res = await fetch(`${base(workspaceId)}/close-date-policy`)
      const json = (await res.json()) as ApiResponse<CloseDatePolicy>
      setPolicy(res.ok && json.success && json.data ? json.data : null)
    } catch {
      setPolicy(null)
    }
  }, [workspaceId])

  useEffect(() => {
    refetch()
  }, [refetch])

  return { policy, refetch }
}

export function updateCrmCloseDatePolicy(
  workspaceId: string,
  patchBody: { warningEnabled?: boolean; lateStageProbability?: number },
) {
  return patch(`${base(workspaceId)}/close-date-policy`, patchBody)
}
