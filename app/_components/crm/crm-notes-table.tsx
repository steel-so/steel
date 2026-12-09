'use client'

import { CRM_TABLE_TOUR_ANCHORS } from '@/app/_components/crm/records/crm-record-table'
import { CrmResourceTable } from '@/app/_components/crm/records/crm-resource-table'
import type { GridColumn } from '@/app/_components/crm/table/grid'
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import {
  type LookupKind,
  useCrmWorkspaceLookups,
} from '@/src/hooks/use-crm-workspace-lookups'
import type { CrmNoteDTO } from '@/types/crm-note'

const LOOKUP_KINDS: LookupKind[] = [
  'companies',
  'people',
  'opportunities',
  'users',
]

const LIST_KEYS = [
  'title',
  'body',
  'companyId',
  'personId',
  'opportunityId',
  'createdAt',
]

const COLUMNS: GridColumn[] = [
  {
    key: 'title',
    header: 'Título',
    kind: 'text',
    primary: true,
    placeholder: 'Reunião de kickoff',
  },
  {
    key: 'body',
    header: 'Conteúdo',
    kind: 'richtext',
    placeholder: 'Resumo…',
  },
  {
    key: 'companyId',
    header: 'Empresa',
    kind: 'relation',
    relationKind: 'companies',
    clearable: true,
  },
  {
    key: 'personId',
    header: 'Pessoa',
    kind: 'relation',
    relationKind: 'people',
    clearable: true,
  },
  {
    key: 'opportunityId',
    header: 'Oportunidade',
    kind: 'relation',
    relationKind: 'opportunities',
    clearable: true,
  },
  {
    key: 'createdById',
    header: 'Criado por',
    kind: 'relation',
    relationKind: 'users',
    readonly: true,
  },
  {
    key: 'updatedById',
    header: 'Atualizado por',
    kind: 'relation',
    relationKind: 'users',
    readonly: true,
  },
  { key: 'createdAt', header: 'Criado em', kind: 'readonly-date' },
  { key: 'updatedAt', header: 'Última atualização', kind: 'readonly-date' },
]

export function CrmNotesTable({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const { items, isLoading, error, isRetrying, refetch } =
    useCrmResourceList<CrmNoteDTO>(workspaceId, 'notes')
  const { lookups } = useCrmWorkspaceLookups(workspaceId, LOOKUP_KINDS)

  return (
    <CrmResourceTable
      workspaceId={workspaceId}
      slug={slug}
      resource='notes'
      title='Notas'
      noun={{ singular: 'nota', plural: 'notas' }}
      columns={COLUMNS}
      listKeys={LIST_KEYS}
      lookups={lookups}
      items={items}
      isLoading={isLoading}
      error={error}
      retrying={isRetrying}
      refetch={refetch}
      searchPlaceholder='Buscar notas…'
      emptyLabel='Você ainda não tem notas.'
      newLabel='Nova nota'
      panel={{}}
      tourAnchors={CRM_TABLE_TOUR_ANCHORS}
    />
  )
}
