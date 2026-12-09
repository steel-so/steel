'use client'

import { useEffect, useState } from 'react'
import type { CrmDashboardLookupsDTO } from '@/types/crm-dashboard'
import { apiFetch } from './_fetch'

const lookupCache = new Map<
  string,
  { at: number; promise: Promise<CrmDashboardLookupsDTO> }
>()
/** Widgets of one screen share one request; names refresh every minute. */
const LOOKUP_TTL_MS = 60_000

export function fetchDashboardLookups(
  workspaceId: string,
  module: 'CRM' | 'COMMUNICATION' = 'CRM',
): Promise<CrmDashboardLookupsDTO> {
  const now = Date.now()
  const key = `${workspaceId}:${module}`
  const hit = lookupCache.get(key)
  if (hit && now - hit.at < LOOKUP_TTL_MS) return hit.promise
  const suffix = module === 'COMMUNICATION' ? '?module=COMMUNICATION' : ''
  const promise = apiFetch<CrmDashboardLookupsDTO>(
    `/api/workspaces/${workspaceId}/crm/dashboards/lookups${suffix}`,
    undefined,
    'Não foi possível carregar os nomes.',
  )
  lookupCache.set(key, { at: now, promise })
  promise.catch(() => lookupCache.delete(key))
  return promise
}

/** Only for tests: forgets the shared lookups. */
export function clearDashboardLookupsCache() {
  lookupCache.clear()
}

/** Stage, pipeline and member names of the workspace. */
export function useDashboardLookups(
  workspaceId: string | null,
  module: 'CRM' | 'COMMUNICATION' = 'CRM',
): CrmDashboardLookupsDTO | null {
  const [lookups, setLookups] = useState<CrmDashboardLookupsDTO | null>(null)
  useEffect(() => {
    if (!workspaceId) return
    let active = true
    fetchDashboardLookups(workspaceId, module)
      .then((value) => {
        if (active) setLookups(value)
      })
      .catch(() => {
        // Without names the widgets fall back to the raw values.
      })
    return () => {
      active = false
    }
  }, [workspaceId, module])
  return lookups
}
