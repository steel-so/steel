'use client'

import { useCallback, useState } from 'react'
import { RecordFilter } from '@/app/_components/crm/records/crm-record-list'
import { CRM_TABLE_TOUR_ANCHORS } from '@/app/_components/crm/records/crm-record-table'
import { CrmResourceTable } from '@/app/_components/crm/records/crm-resource-table'
import type { GridColumn } from '@/app/_components/crm/table/grid'
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import {
  type LookupKind,
  useCrmWorkspaceLookups,
} from '@/src/hooks/use-crm-workspace-lookups'
import type {
  CrmBillingTypeDTO,
  CrmCatalogItemKindDTO,
  CrmProductDTO,
} from '@/types/crm-product'

const LOOKUP_KINDS: LookupKind[] = ['users']

const BILLING_TYPES: CrmBillingTypeDTO[] = ['ONE_TIME', 'MONTHLY', 'YEARLY']

const BILLING_LABELS: Record<CrmBillingTypeDTO, string> = {
  ONE_TIME: 'Único',
  MONTHLY: 'Mensal',
  YEARLY: 'Anual',
}

const BILLING_STYLES: Record<CrmBillingTypeDTO, string> = {
  ONE_TIME: 'bg-slate-500/15 text-slate-600',
  MONTHLY: 'bg-blue-500/15 text-blue-600',
  YEARLY: 'bg-violet-500/15 text-violet-600',
}

const KINDS: CrmCatalogItemKindDTO[] = ['PRODUCT', 'SERVICE', 'PLAN']

const KIND_LABELS: Record<CrmCatalogItemKindDTO, string> = {
  PRODUCT: 'Produto',
  SERVICE: 'Serviço',
  PLAN: 'Plano',
}

const KIND_STYLES: Record<CrmCatalogItemKindDTO, string> = {
  PRODUCT: 'bg-emerald-500/15 text-emerald-600',
  SERVICE: 'bg-amber-500/15 text-amber-600',
  PLAN: 'bg-blue-500/15 text-blue-600',
}

const KIND_OPTIONS = KINDS.map((kind) => ({
  value: kind,
  label: KIND_LABELS[kind],
}))

const LIST_KEYS = ['name', 'kind', 'sku', 'unitPrice', 'billingType', 'active']

const COLUMNS: GridColumn[] = [
  {
    key: 'name',
    header: 'Nome',
    kind: 'text',
    required: true,
    primary: true,
    placeholder: 'Plano Pro',
  },
  {
    key: 'kind',
    header: 'Tipo',
    kind: 'select',
    required: true,
    defaultValue: 'PRODUCT',
    options: KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] })),
    optionStyles: KIND_STYLES,
  },
  { key: 'sku', header: 'SKU', kind: 'text', placeholder: 'PRO-001' },
  { key: 'unitPrice', header: 'Preço', kind: 'money', placeholder: '199' },
  {
    key: 'billingType',
    header: 'Cobrança',
    kind: 'select',
    defaultValue: 'ONE_TIME',
    options: BILLING_TYPES.map((b) => ({ value: b, label: BILLING_LABELS[b] })),
    optionStyles: BILLING_STYLES,
  },
  {
    key: 'description',
    header: 'Descrição',
    kind: 'text',
    placeholder: 'Resumo do produto ou serviço',
  },
  { key: 'active', header: 'Ativo', kind: 'boolean', defaultValue: true },
  {
    key: 'ownerId',
    header: 'Responsável',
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

export function CrmProductsTable({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const { items, isLoading, error, isRetrying, refetch } =
    useCrmResourceList<CrmProductDTO>(workspaceId, 'products')
  const { lookups } = useCrmWorkspaceLookups(workspaceId, LOOKUP_KINDS)
  const [kind, setKind] = useState('')
  const byKind = useCallback(
    (product: CrmProductDTO) => product.kind === kind,
    [kind],
  )

  return (
    <CrmResourceTable
      workspaceId={workspaceId}
      slug={slug}
      resource='products'
      title='Produtos e serviços'
      noun={{ singular: 'produto ou serviço', plural: 'produtos e serviços' }}
      columns={COLUMNS}
      listKeys={LIST_KEYS}
      lookups={lookups}
      items={items}
      isLoading={isLoading}
      error={error}
      retrying={isRetrying}
      refetch={refetch}
      searchPlaceholder='Buscar produtos e serviços…'
      emptyLabel='Você ainda não tem produtos nem serviços.'
      newLabel='Novo produto ou serviço'
      panel={{}}
      rowFilter={kind ? byKind : undefined}
      filters={
        <RecordFilter
          label='Tipo'
          value={kind}
          onChange={setKind}
          options={KIND_OPTIONS}
        />
      }
      activeFilters={kind ? 1 : 0}
      onClearFilters={() => setKind('')}
      tourAnchors={CRM_TABLE_TOUR_ANCHORS}
    />
  )
}
