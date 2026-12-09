'use client'

import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  Money03Icon,
  RepeatIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { type FormEvent, useMemo, useState } from 'react'
import { CrmMetricCard } from '@/app/_components/crm/section/crm-metric-card'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import {
  type RenewalFilters,
  useCrmRenewals,
  useSetCrmRenewalStatus,
} from '@/src/hooks/use-crm-customer-growth'
import { useCrmWorkspaceLookups } from '@/src/hooks/use-crm-workspace-lookups'
import {
  CRM_RENEWAL_STATUS_LABELS,
  CRM_RENEWAL_STATUSES,
  LOST_RENEWAL_STATUSES,
  RENEWAL_BUCKET_LABELS,
  type RenewalBucket,
  type RenewalStatus,
} from '@/src/lib/crm-customer-renewals'
import type { CrmRenewalRowDTO } from '@/src/schemas/crm-customer-growth.schema'
import { formatBrl, formatRecordDate } from '../records/crm-record-format'
import { RecordAvatar, RecordFilter } from '../records/crm-record-list'
import { CrmRecordTable, type RecordColumn } from '../records/crm-record-table'
import { CrmCustomerViewTabs } from './crm-customer-view-tabs'
import { BILLING_LABEL } from './customer-parts'

type BoardRow = CrmRenewalRowDTO & { id: string; name: string }

const BUCKET_TONE: Record<RenewalBucket, string> = {
  OVERDUE: 'bg-red-500/10 text-red-700 dark:text-red-400',
  D0_30: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  D31_60: 'bg-yellow-500/10 text-yellow-700 dark:text-yellow-400',
  D61_90: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  LATER: 'bg-muted text-muted-foreground',
}

const percent = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  maximumFractionDigits: 0,
})

function ChurnReasonDialog({
  status,
  onCancel,
  onConfirm,
  pending,
}: {
  status: RenewalStatus
  onCancel: () => void
  onConfirm: (reason: string) => void
  pending: boolean
}) {
  const [reason, setReason] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    if (reason.trim()) onConfirm(reason.trim())
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onCancel()}>
      <DialogContent>
        <DialogTitle>
          Marcar como {CRM_RENEWAL_STATUS_LABELS[status].toLowerCase()}
        </DialogTitle>
        <form onSubmit={submit} className='mt-2 flex flex-col gap-3'>
          <Textarea
            aria-label='Motivo do churn'
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder='Motivo (ex.: foi para o concorrente)'
          />
          <div className='flex justify-end gap-2'>
            <Button type='button' variant='ghost' onClick={onCancel}>
              Cancelar
            </Button>
            <Button type='submit' disabled={pending || !reason.trim()}>
              Confirmar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** "Renovações": contracts coming up for renewal, by due date bucket. */
export function CrmCustomerRenewals({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const [bucket, setBucket] = useState<RenewalBucket | ''>('')
  const [status, setStatus] = useState<RenewalStatus | ''>('')
  const [ownerId, setOwnerId] = useState('')
  const [search, setSearch] = useState('')
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [lost, setLost] = useState<{
    row: BoardRow
    status: RenewalStatus
  } | null>(null)

  const filters: RenewalFilters = {
    ...(bucket ? { bucket } : {}),
    ...(status ? { status } : {}),
    ...(ownerId ? { ownerId } : {}),
    ...(search.trim() ? { q: search.trim() } : {}),
  }
  const { data, isLoading, error } = useCrmRenewals(workspaceId, filters)
  const { lookups } = useCrmWorkspaceLookups(workspaceId, ['users'])
  const setRenewal = useSetCrmRenewalStatus(workspaceId)

  const rows: BoardRow[] = useMemo(
    () =>
      (data?.rows ?? []).map((row) => ({
        ...row,
        id: row.contractId,
        name: row.customerName,
      })),
    [data],
  )

  async function change(
    row: BoardRow,
    next: RenewalStatus,
    churnReason?: string,
  ) {
    try {
      await setRenewal.mutateAsync({
        customerId: row.customerId,
        contractId: row.contractId,
        data: { renewalStatus: next, churnReason },
      })
      notify.success('Renovação atualizada')
      setLost(null)
    } catch (failure) {
      notify.error(failure)
    }
  }

  const columns: RecordColumn<BoardRow>[] = [
    {
      key: 'customer',
      header: 'Cliente',
      sortValue: (row) => row.customerName,
      className: 'min-w-44',
      cell: (row) => (
        <Link
          href={`/${slug}/crm/customers/${row.customerId}`}
          onClick={(event) => event.stopPropagation()}
          className='truncate font-medium hover:underline'
        >
          {row.customerName}
        </Link>
      ),
    },
    {
      key: 'contract',
      header: 'Contrato',
      sortValue: (row) => row.contractName,
      className: 'min-w-40',
      cell: (row) => (
        <div className='flex min-w-0 flex-col'>
          <span className='truncate'>{row.contractName}</span>
          <span className='text-muted-foreground text-xs'>
            {BILLING_LABEL[row.billingType]}
          </span>
        </div>
      ),
    },
    {
      key: 'value',
      header: 'Valor',
      sortValue: (row) => row.value,
      className: 'whitespace-nowrap',
      cell: (row) => formatBrl(row.value) ?? '—',
    },
    {
      key: 'due',
      header: 'Vencimento',
      sortValue: (row) => row.dueAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <div className='flex items-center gap-2'>
          <span>{formatRecordDate(row.dueAt)}</span>
          <span
            data-testid={`bucket-${row.bucket}`}
            className={cn(
              'rounded-full px-2 py-0.5 font-medium text-xs',
              BUCKET_TONE[row.bucket],
            )}
          >
            {row.daysUntilDue < 0
              ? `${Math.abs(row.daysUntilDue)}d em atraso`
              : `em ${row.daysUntilDue}d`}
          </span>
        </div>
      ),
    },
    {
      key: 'autoRenew',
      header: 'Renova sozinho',
      cell: (row) => (row.autoRenew ? 'Sim' : 'Não'),
    },
    {
      key: 'owner',
      header: 'Responsável',
      sortValue: (row) => row.ownerName,
      cell: (row) =>
        row.ownerName ? (
          <div className='flex items-center gap-2'>
            <RecordAvatar name={row.ownerName} className='size-6 text-[10px]' />
            <span className='truncate'>{row.ownerName}</span>
          </div>
        ) : (
          <span className='text-muted-foreground'>—</span>
        ),
    },
    {
      key: 'status',
      header: 'Renovação',
      sortValue: (row) => CRM_RENEWAL_STATUS_LABELS[row.renewalStatus],
      className: 'min-w-40',
      cell: (row) => (
        <span
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <select
            aria-label={`Status da renovação de ${row.contractName}`}
            className='h-8 rounded-md border bg-background px-2 text-sm'
            value={row.renewalStatus}
            disabled={setRenewal.isPending}
            onChange={(event) => {
              const next = event.target.value as RenewalStatus
              if (LOST_RENEWAL_STATUSES.includes(next)) {
                setLost({ row, status: next })
              } else {
                void change(row, next)
              }
            }}
          >
            {CRM_RENEWAL_STATUSES.map((value) => (
              <option key={value} value={value}>
                {CRM_RENEWAL_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
          {row.churnReason ? (
            <span className='mt-0.5 block truncate text-muted-foreground text-xs'>
              {row.churnReason}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'opportunity',
      header: 'Oportunidade',
      cell: (row) =>
        row.opportunityId ? (
          <Link
            href={`/${slug}/crm/opportunities?record=${row.opportunityId}`}
            onClick={(event) => event.stopPropagation()}
            className='text-primary text-sm hover:underline'
          >
            Abrir
          </Link>
        ) : (
          <span className='text-muted-foreground'>—</span>
        ),
    },
  ]

  const kpis = data?.kpis
  const buckets = data?.buckets ?? []
  const allCount = buckets.reduce((sum, item) => sum + item.count, 0)

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <div
        className='grid shrink-0 grid-cols-2 gap-3 border-b p-4 lg:grid-cols-4'
        data-testid='renewal-kpis'
      >
        <CrmMetricCard
          icon={RepeatIcon}
          label='Taxa de renovação'
          value={
            kpis?.renewalRate == null ? '—' : percent.format(kpis.renewalRate)
          }
          hint={`Últimos ${kpis?.periodDays ?? 90} dias`}
        />
        <CrmMetricCard
          icon={CheckmarkCircle02Icon}
          label='Valor renovado'
          value={formatBrl(kpis?.renewedValue ?? 0) ?? '—'}
          hint={`${kpis?.renewedCount ?? 0} contratos`}
        />
        <CrmMetricCard
          icon={Alert02Icon}
          label='Churn'
          value={formatBrl(kpis?.churnedValue ?? 0) ?? '—'}
          hint={`${kpis?.lostCount ?? 0} contratos`}
          trend={kpis && kpis.lostCount > 0 ? 'down' : undefined}
        />
        <CrmMetricCard
          icon={Money03Icon}
          label='Valor em risco'
          value={formatBrl(kpis?.valueAtRisk ?? 0) ?? '—'}
          hint='Vencidos e até 90 dias'
        />
      </div>
      <div className='min-h-0 flex-1'>
        <CrmRecordTable
          title='Renovações'
          total={rows.length}
          rows={rows}
          columns={columns}
          onSelect={() => undefined}
          search={search}
          onSearch={setSearch}
          searchPlaceholder='Buscar renovações…'
          isLoading={isLoading}
          emptyLabel={
            error
              ? `Não foi possível carregar as renovações. ${error.message}`
              : 'Nenhum contrato para renovar neste filtro.'
          }
          checked={checked}
          onCheckedChange={setChecked}
          onClearFilters={() => {
            setSearch('')
            setStatus('')
            setOwnerId('')
          }}
          activeFilters={(status ? 1 : 0) + (ownerId ? 1 : 0)}
          filters={
            <>
              <RecordFilter
                label='Renovação'
                value={status}
                onChange={(value) => setStatus(value as RenewalStatus | '')}
                options={CRM_RENEWAL_STATUSES.map((value) => ({
                  value,
                  label: CRM_RENEWAL_STATUS_LABELS[value],
                }))}
              />
              <RecordFilter
                label='Responsável'
                value={ownerId}
                onChange={setOwnerId}
                options={lookups.options.users}
              />
            </>
          }
          options={
            <>
              <CrmCustomerViewTabs slug={slug} active='renewals' />
              <fieldset
                aria-label='Faixa de vencimento'
                className='flex items-center gap-1 min-w-0 border-0 p-0 m-0'
              >
                <button
                  type='button'
                  aria-pressed={bucket === ''}
                  onClick={() => setBucket('')}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-sm transition-colors hover:bg-muted',
                    bucket === '' && 'bg-muted font-medium',
                  )}
                >
                  Todos{' '}
                  <span className='font-mono text-[11px] text-muted-foreground'>
                    {allCount}
                  </span>
                </button>
                {buckets
                  .filter((item) => item.bucket !== 'LATER')
                  .map((item) => (
                    <button
                      key={item.bucket}
                      type='button'
                      aria-pressed={bucket === item.bucket}
                      onClick={() => setBucket(item.bucket)}
                      className={cn(
                        'rounded-md px-2.5 py-1 text-sm transition-colors hover:bg-muted',
                        bucket === item.bucket && 'bg-muted font-medium',
                      )}
                    >
                      {RENEWAL_BUCKET_LABELS[item.bucket]}{' '}
                      <span className='font-mono text-[11px] text-muted-foreground'>
                        {item.count} · {formatBrl(item.value)}
                      </span>
                    </button>
                  ))}
              </fieldset>
            </>
          }
        />
      </div>
      {lost ? (
        <ChurnReasonDialog
          status={lost.status}
          pending={setRenewal.isPending}
          onCancel={() => setLost(null)}
          onConfirm={(reason) => void change(lost.row, lost.status, reason)}
        />
      ) : null}
    </div>
  )
}
