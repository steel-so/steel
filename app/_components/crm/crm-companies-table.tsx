'use client'

import { useMemo, useState } from 'react'
import { CnpjBulkDialog } from '@/app/_components/crm/cnpj/cnpj-bulk-dialog'
import { CompanyEnrichmentPanel } from '@/app/_components/crm/cnpj/company-enrichment-panel'
import { CrmNlSearchBar } from '@/app/_components/crm/crm-nl-search-bar'
import {
  applyNlResult,
  type CrmNlAnyResult,
} from '@/app/_components/crm/crm-nl-search-result'
import { CrmTimeline } from '@/app/_components/crm/timeline/crm-timeline'
import { CrmRecordTimeline } from '@/app/_components/crm/crm-record-timeline'
import { CustomerHealthPanel } from '@/app/_components/crm/health/health-panel'
import { CrmImportButton } from '@/app/_components/crm/import/crm-import-dialog'
import { DataTable } from '@/app/_components/crm/table/data-table'
import type { GridColumn } from '@/app/_components/crm/table/grid'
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
  const { items, isLoading, error, refetch } = list
  const { lookups } = useCrmWorkspaceLookups(workspaceId, LOOKUP_KINDS)
  const { data: customFields } = useCrmCustomFields(workspaceId, 'COMPANY')
  const canEdit = useCan('companies', 'EDIT')
  const isPrivileged = useIsPrivileged()

  const columns = useMemo(
    () => [...COLUMNS, ...customFieldColumns(customFields ?? [])],
    [customFields],
  )
  // Achata `customFields.cf_<id>` para o topo do registro — as colunas
  // dinâmicas leem `row.original[col.key]` (`cf_<id>`) diretamente.
  const [nlResult, setNlResult] = useState<CrmNlAnyResult | null>(null)
  const rows = useMemo(
    () =>
      applyNlResult(items, nlResult).map((item) => ({
        ...item,
        ...(item.customFields ?? {}),
      })),
    [items, nlResult],
  )

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <CrmNlSearchBar
        workspaceId={workspaceId}
        entity='companies'
        onResult={setNlResult}
      />
      <div className='min-h-0 flex-1'>
        <DataTable
          columns={columns}
          data={rows}
          workspaceId={workspaceId}
          slug={slug}
          resource='companies'
          createTitle='empresa'
          lookups={lookups}
          isLoading={isLoading}
          error={error}
          searchPlaceholder='Buscar empresas…'
          refetch={refetch}
          headerExtra={
            <>
              <CrmImportButton
                workspaceId={workspaceId}
                entity='companies'
                onImported={refetch}
              />
              {isPrivileged ? (
                <CnpjBulkDialog
                  workspaceId={workspaceId}
                  onFinished={refetch}
                />
              ) : null}
            </>
          }
          renderRecordExtra={(record) => (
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
          )}
        />
      </div>
    </div>
  )
}
