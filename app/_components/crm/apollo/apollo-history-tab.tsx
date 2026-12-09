'use client'

import { useMemo } from 'react'
import {
  CRM_TABLE_TOUR_ANCHORS,
  CrmRecordTable,
  type RecordColumn,
} from '@/app/_components/crm/records/crm-record-table'
import { useRecordSearch } from '@/app/_components/crm/records/use-record-search'
import { queryTableState } from '@/app/_components/crm/table/query-table-state'
import { Badge } from '@/components/ui/badge'
import { useCrmApolloImports } from '@/src/hooks/use-crm-apollo'
import type { CrmApolloImportDTO } from '@/types/crm-apollo'
import {
  formatDateTime,
  IMPORT_STATUS_LABELS,
  IMPORT_STATUS_VARIANT,
  SKIP_REASON_LABELS,
} from './apollo-labels'

const sourceLabel = (item: CrmApolloImportDTO) =>
  item.source === 'SEARCH' ? 'Busca' : 'Lista da Apollo'

const NUMERIC = 'text-right'

const IMPORT_COLUMNS: RecordColumn<CrmApolloImportDTO>[] = [
  {
    key: 'createdAt',
    header: 'Início',
    className: 'whitespace-nowrap',
    cell: (item) => formatDateTime(item.createdAt),
    sortValue: (item) => new Date(item.createdAt),
  },
  {
    key: 'source',
    header: 'Origem',
    cell: sourceLabel,
    sortValue: sourceLabel,
  },
  {
    key: 'status',
    header: 'Situação',
    cell: (item) => (
      <div className='flex min-w-0 flex-col gap-1'>
        <Badge variant={IMPORT_STATUS_VARIANT[item.status]}>
          {IMPORT_STATUS_LABELS[item.status]}
        </Badge>
        {item.error ? (
          <span className='max-w-64 whitespace-normal break-words text-destructive text-xs'>
            {item.error}
          </span>
        ) : null}
      </div>
    ),
    sortValue: (item) => IMPORT_STATUS_LABELS[item.status],
  },
  {
    key: 'requested',
    header: 'Pedidos',
    className: NUMERIC,
    cell: (item) => item.requestedCount,
  },
  {
    key: 'created',
    header: 'Criados',
    className: NUMERIC,
    cell: (item) => item.createdCount,
    sortValue: (item) => item.createdCount,
  },
  {
    key: 'skipped',
    header: 'Ignorados',
    className: NUMERIC,
    cell: (item) => (
      <>
        {item.skippedCount}
        <SkipReasons reasons={item.skipReasons} />
      </>
    ),
  },
  {
    key: 'failed',
    header: 'Falhas',
    className: NUMERIC,
    cell: (item) => item.failedCount,
    sortValue: (item) => item.failedCount,
  },
  {
    key: 'credits',
    header: 'Créditos',
    className: NUMERIC,
    cell: (item) => (
      <>
        {item.creditsConsumed}
        {item.revealPhones ? (
          <span className='block whitespace-normal text-muted-foreground text-xs'>
            {item.phonesReceived} com telefone · {item.phonesRequested}{' '}
            consultados
          </span>
        ) : null}
      </>
    ),
    sortValue: (item) => item.creditsConsumed,
  },
]

const importSearchText = (item: CrmApolloImportDTO) =>
  `${sourceLabel(item)} ${IMPORT_STATUS_LABELS[item.status]} ${formatDateTime(item.createdAt)}`

/** "Histórico de importações": counts and credits, polled while one runs. */
export function ApolloHistoryTab({ workspaceId }: { workspaceId: string }) {
  const imports = useCrmApolloImports(workspaceId)
  const tableState = queryTableState(imports)
  const items = useMemo(() => imports.data ?? [], [imports.data])
  const { search, setSearch, filtered } = useRecordSearch(
    items,
    importSearchText,
  )

  return (
    <div className='flex max-h-[28rem] min-h-0 flex-col overflow-hidden rounded-lg border'>
      <CrmRecordTable
        title='Histórico de importações'
        total={items.length}
        rows={filtered}
        columns={IMPORT_COLUMNS}
        search={search}
        onSearch={setSearch}
        searchPlaceholder='Buscar importações'
        isLoading={imports.isLoading}
        emptyLabel='Nenhuma importação ainda. Busque pessoas ou escolha uma lista para começar.'
        error={tableState.error}
        retrying={tableState.retrying}
        onRetry={() => void imports.refetch()}
        tourAnchors={CRM_TABLE_TOUR_ANCHORS}
      />
    </div>
  )
}

/** Why people were ignored, one line per reason (pt-BR). */
function SkipReasons({ reasons }: { reasons: Record<string, number> }) {
  const entries = Object.entries(reasons)
  if (entries.length === 0) return null
  return (
    <ul className='mt-1 flex max-w-64 flex-col gap-0.5 text-left text-muted-foreground text-xs'>
      {entries.map(([reason, count]) => (
        <li key={reason}>
          <strong>{count}</strong> · {SKIP_REASON_LABELS[reason] ?? reason}
        </li>
      ))}
    </ul>
  )
}
