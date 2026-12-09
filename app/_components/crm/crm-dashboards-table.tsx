'use client'

import { useRouter } from 'next/navigation'
import { CRM_TABLE_TOUR_ANCHORS } from '@/app/_components/crm/records/crm-record-table'
import { CrmResourceTable } from '@/app/_components/crm/records/crm-resource-table'
import type { GridColumn } from '@/app/_components/crm/table/grid'
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import {
  type LookupKind,
  useCrmWorkspaceLookups,
} from '@/src/hooks/use-crm-workspace-lookups'
import type { CrmDashboardDTO } from '@/types/crm-dashboard'

const LOOKUP_KINDS: LookupKind[] = ['users']

const COLUMNS: GridColumn[] = [
  {
    key: 'title',
    header: 'Título',
    kind: 'text',
    required: true,
    primary: true,
    placeholder: 'Painel sem título',
  },
  {
    key: 'createdById',
    header: 'Criado por',
    kind: 'relation',
    relationKind: 'users',
    readonly: true,
  },
  { key: 'createdAt', header: 'Data de criação', kind: 'readonly-date' },
  { key: 'updatedAt', header: 'Última atualização', kind: 'readonly-date' },
]

export function CrmDashboardsTable({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const router = useRouter()
  const { items, isLoading, error, isRetrying, refetch } =
    useCrmResourceList<CrmDashboardDTO>(workspaceId, 'dashboards')
  const { lookups } = useCrmWorkspaceLookups(workspaceId, LOOKUP_KINDS)
  const openDashboard = (dashboard: CrmDashboardDTO) =>
    router.push(`/${slug}/crm/dashboards/${dashboard.id}`)

  return (
    <CrmResourceTable
      workspaceId={workspaceId}
      slug={slug}
      resource='dashboards'
      title='Painéis'
      noun={{ singular: 'painel', plural: 'painéis' }}
      columns={COLUMNS}
      lookups={lookups}
      items={items}
      isLoading={isLoading}
      error={error}
      retrying={isRetrying}
      refetch={refetch}
      searchPlaceholder='Buscar painéis…'
      emptyLabel='Você ainda não tem painéis.'
      newLabel='Novo painel'
      onCreated={openDashboard}
      onOpen={openDashboard}
      renameField='title'
      tourAnchors={CRM_TABLE_TOUR_ANCHORS}
    />
  )
}
