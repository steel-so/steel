'use client'

import { useCallback, useEffect, useState } from 'react'
import type {
  CrmDashboardSettings,
  DashboardTemplate,
} from '@/src/schemas/crm-dashboard.schema'
import type { CrmDashboardDTO } from '@/types/crm-dashboard'
import { apiFetch, apiFetchJson } from './_fetch'

function dashboardsUrl(workspaceId: string, basePath = 'crm'): string {
  return `/api/workspaces/${workspaceId}/${basePath}/dashboards`
}

/** One dashboard (title, screens and filters), with refetch. */
export function useCrmDashboard(
  workspaceId: string,
  dashboardId: string,
  basePath = 'crm',
) {
  const [dashboard, setDashboard] = useState<CrmDashboardDTO | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    if (!workspaceId) return
    try {
      setDashboard(
        await apiFetch<CrmDashboardDTO>(
          `${dashboardsUrl(workspaceId, basePath)}/${dashboardId}`,
          undefined,
          'Não foi possível carregar o painel.',
        ),
      )
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro de rede.')
    }
  }, [workspaceId, dashboardId, basePath])

  useEffect(() => {
    void refetch()
  }, [refetch])

  return { dashboard, setDashboard, error, refetch }
}

export function updateCrmDashboardSettings(
  workspaceId: string,
  dashboardId: string,
  settings: CrmDashboardSettings,
  basePath = 'crm',
): Promise<CrmDashboardDTO> {
  return apiFetchJson<CrmDashboardDTO>(
    `${dashboardsUrl(workspaceId, basePath)}/${dashboardId}`,
    'PATCH',
    { settings },
    'Não foi possível salvar as configurações do painel.',
  )
}

/** Creates a ready-made dashboard ("Vendas"). */
export function createCrmDashboardFromTemplate(
  workspaceId: string,
  template: DashboardTemplate,
): Promise<CrmDashboardDTO> {
  return apiFetchJson<CrmDashboardDTO>(
    `${dashboardsUrl(workspaceId)}/templates`,
    'POST',
    { template },
    'Não foi possível criar o painel.',
  )
}
