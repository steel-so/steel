'use client'

import { useMemo, useState } from 'react'
import { DataTable } from '@/app/_components/crm/table/data-table'
import type { GridColumn } from '@/app/_components/crm/table/grid'
import { Button } from '@/components/ui/button'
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

type KindFilter = 'ALL' | CrmCatalogItemKindDTO

const KIND_FILTERS: { value: KindFilter; label: string }[] = [
  { value: 'ALL', label: 'Todos' },
  { value: 'PRODUCT', label: 'Produtos' },
  { value: 'SERVICE', label: 'Serviços' },
  { value: 'PLAN', label: 'Planos' },
]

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
  const list = useCrmResourceList<CrmProductDTO>(workspaceId, 'products')
  const { items, isLoading, error, isRetrying, refetch } = list
  const { lookups } = useCrmWorkspaceLookups(workspaceId, LOOKUP_KINDS)

  const [kindFilter, setKindFilter] = useState<KindFilter>('ALL')
  const columns = useMemo(() => COLUMNS, [])
  const visible = useMemo(
    () =>
      kindFilter === 'ALL'
        ? items
        : items.filter((item) => item.kind === kindFilter),
    [items, kindFilter],
  )

  return (
    <DataTable
      columns={columns}
      data={visible}
      workspaceId={workspaceId}
      slug={slug}
      resource='products'
      createTitle='produto ou serviço'
      lookups={lookups}
      isLoading={isLoading}
      error={error}
      retrying={isRetrying}
      searchPlaceholder='Buscar produtos e serviços…'
      refetch={refetch}
      headerExtra={
        <div className='flex items-center gap-1'>
          {KIND_FILTERS.map((f) => (
            <Button
              key={f.value}
              size='sm'
              variant={kindFilter === f.value ? 'secondary' : 'ghost'}
              aria-pressed={kindFilter === f.value}
              onClick={() => setKindFilter(f.value)}
            >
              {f.label}
            </Button>
          ))}
        </div>
      }
    />
  )
}
