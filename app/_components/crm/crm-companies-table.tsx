'use client'

import { useMemo } from 'react'
import { CnpjBulkDialog } from '@/app/_components/crm/cnpj/cnpj-bulk-dialog'
import { CompanyEnrichmentPanel } from '@/app/_components/crm/cnpj/company-enrichment-panel'
import { CrmRecordTimeline } from '@/app/_components/crm/crm-record-timeline'
import { CustomerHealthPanel } from '@/app/_components/crm/health/health-panel'
import { CrmImportButton } from '@/app/_components/crm/import/crm-import-dialog'
import { CRM_TABLE_TOUR_ANCHORS } from '@/app/_components/crm/records/crm-record-table'
import { CrmResourceTable } from '@/app/_components/crm/records/crm-resource-table'
import type { GridColumn } from '@/app/_components/crm/table/grid'
import { CrmTimeline } from '@/app/_components/crm/timeline/crm-timeline'
import { Customer360Panel } from '@/app/_components/customer-360/customer-360-panel'
import { CustomerContactButtons } from '@/app/_components/customer-360/customer-contact-buttons'
import { RecordDocumentsSection } from '@/app/_components/documents/record-documents-section'
import {
  useCan,
  useIsPrivileged,
} from '@/app/_components/workspace/workspace-permissions'
import {
  customFieldColumns,
  useCrmCustomFields,
} from '@/src/hooks/use-crm-custom-field'
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import {
  type LookupKind,
  useCrmWorkspaceLookups,
} from '@/src/hooks/use-crm-workspace-lookups'
import type { CrmCompanyDTO } from '@/types/crm-company'

const LOOKUP_KINDS: LookupKind[] = ['users']

const LIST_KEYS = [
  'name',
  'cnpj',
  'tradeName',
  'emails',
  'phones',
  'domain',
  'size',
  'registrationStatus',
  'employees',
  'arr',
  'icp',
  'accountOwnerId',
  'updatedAt',
]

const COLUMNS: GridColumn[] = [
  {
    key: 'cnpj',
    header: 'CNPJ',
    kind: 'cnpj',
    primary: true,
    placeholder: '00.000.000/0000-00',
  },
  {
    key: 'name',
    header: 'Nome',
    kind: 'text',
    required: true,
    placeholder: 'Acme Inc',
  },
  {
    key: 'legalName',
    header: 'Razão social',
    kind: 'text',
    placeholder: 'Acme Comércio Ltda',
  },
  {
    key: 'tradeName',
    header: 'Nome fantasia',
    kind: 'text',
    placeholder: 'Acme',
  },
  {
    key: 'emails',
    header: 'E-mails',
    kind: 'tags',
    placeholder: 'contato@acme.com, financeiro@acme.com',
  },
  {
    key: 'phones',
    header: 'Telefones',
    kind: 'tags',
    placeholder: '(11) 2395-8400',
  },
  { key: 'domain', header: 'Domínio', kind: 'link', placeholder: 'acme.com' },
  {
    key: 'linkedin',
    header: 'LinkedIn',
    kind: 'link',
    placeholder: 'linkedin.com/company/acme',
  },
  { key: 'address', header: 'Endereço (CEP)', kind: 'address' },
  {
    key: 'employees',
    header: 'Funcionários',
    kind: 'number',
    placeholder: '120',
  },
  { key: 'cnaeCode', header: 'CNAE', kind: 'text', placeholder: '4711302' },
  {
    key: 'cnaeDescription',
    header: 'Atividade principal',
    kind: 'text',
    placeholder: 'Comércio varejista de mercadorias em geral',
  },
  {
    key: 'size',
    header: 'Porte',
    kind: 'select',
    clearable: true,
    options: [
      { value: 'ME', label: 'Microempresa' },
      { value: 'EPP', label: 'Empresa de pequeno porte' },
      { value: 'DEMAIS', label: 'Demais' },
    ],
  },
  {
    key: 'legalNature',
    header: 'Natureza jurídica',
    kind: 'text',
    placeholder: 'Sociedade Empresária Limitada',
  },
  {
    key: 'registrationStatus',
    header: 'Situação cadastral',
    kind: 'text',
    placeholder: 'Ativa',
  },
  { key: 'openedAt', header: 'Abertura', kind: 'date', dateOnly: true },
  {
    key: 'shareCapital',
    header: 'Capital social',
    kind: 'money',
    placeholder: '100000',
  },
  {
    key: 'arr',
    header: 'Receita anual (ARR)',
    kind: 'money',
    placeholder: '250000',
  },
  { key: 'icp', header: 'Cliente ideal (ICP)', kind: 'boolean' },
  {
    key: 'accountOwnerId',
    header: 'Responsável pela conta',
    kind: 'relation',
    relationKind: 'users',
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

export function CrmCompaniesTable({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const list = useCrmResourceList<CrmCompanyDTO>(workspaceId, 'companies')
  const { items, isLoading, error, isRetrying, refetch } = list
  const { lookups } = useCrmWorkspaceLookups(workspaceId, LOOKUP_KINDS)
  const { data: customFields } = useCrmCustomFields(workspaceId, 'COMPANY')
  const canEdit = useCan('companies', 'EDIT')
  const isPrivileged = useIsPrivileged()

  const columns = useMemo(
    () => [...COLUMNS, ...customFieldColumns(customFields ?? [])],
    [customFields],
  )
  const listKeys = useMemo(
    () => [
      ...LIST_KEYS,
      ...customFieldColumns(customFields ?? []).map((c) => c.key),
    ],
    [customFields],
  )
  // Achata `customFields.cf_<id>` para o topo do registro: as colunas
  // dinâmicas leem `row[col.key]` (`cf_<id>`) diretamente.
  const rows = useMemo(
    () =>
      items.map((item) => ({
        ...item,
        ...(item.customFields ?? {}),
      })),
    [items],
  )

  return (
    <CrmResourceTable
      workspaceId={workspaceId}
      slug={slug}
      resource='companies'
      title='Empresas'
      noun={{ singular: 'empresa', plural: 'empresas' }}
      columns={columns}
      listKeys={listKeys}
      lookups={lookups}
      items={rows}
      isLoading={isLoading}
      error={error}
      retrying={isRetrying}
      refetch={refetch}
      searchPlaceholder='Buscar empresas…'
      emptyLabel='Nenhuma empresa ainda.'
      newLabel='Nova empresa'
      rowLabel={(row) => row.name}
      tourAnchors={CRM_TABLE_TOUR_ANCHORS}
      options={
        <>
          <CrmImportButton
            workspaceId={workspaceId}
            entity='companies'
            onImported={refetch}
          />
          {isPrivileged ? (
            <CnpjBulkDialog workspaceId={workspaceId} onFinished={refetch} />
          ) : null}
        </>
      }
      panel={{
        renderExtra: (record) => (
          <div className='flex flex-col gap-4'>
            <CustomerContactButtons
              workspaceId={workspaceId}
              slug={slug}
              target={{ companyId: record.id }}
            />
            <Customer360Panel
              workspaceId={workspaceId}
              slug={slug}
              companyId={record.id}
            />
            <CustomerHealthPanel
              workspaceId={workspaceId}
              companyId={record.id}
              canEdit={canEdit}
            />
            <CompanyEnrichmentPanel
              workspaceId={workspaceId}
              companyId={record.id}
              cnpj={record.cnpj}
              canEdit={canEdit}
              onApplied={refetch}
            />
            <RecordDocumentsSection
              workspaceId={workspaceId}
              slug={slug}
              link={{ companyId: record.id }}
              listBy='companyId'
            />
            <CrmRecordTimeline
              workspaceId={workspaceId}
              companyId={record.id}
              userMap={lookups.maps.users}
            />
            <CrmTimeline
              workspaceId={workspaceId}
              workspaceSlug={slug}
              entity={{ type: 'COMPANY', id: record.id }}
            />
          </div>
        ),
      }}
    />
  )
}
