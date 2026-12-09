'use client'

import {
  Calendar01Icon,
  Mail01Icon,
  TelephoneIcon,
  WhatsappIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import { type FormEvent, useMemo, useState } from 'react'
import {
  CallButton,
  WhatsAppButton,
} from '@/app/_components/contact-actions/contact-buttons'
import {
  BlockedBadge,
  useBlockedRows,
} from '@/app/_components/crm/communication-block/blocked-badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import {
  useCreateCrmCustomer,
  useCrmCustomerRecord,
  useCrmCustomerRecords,
} from '@/src/hooks/use-crm-customer-records'
import { useCrmWorkspaceLookups } from '@/src/hooks/use-crm-workspace-lookups'
import type {
  CrmCustomerRecordDTO,
  CrmCustomerStatus,
} from '@/src/schemas/crm-customer-record.schema'
import { formatRecordDate } from '../records/crm-record-format'
import { RecordAvatar, RecordFilter } from '../records/crm-record-list'
import { CrmRecordSheet } from '../records/crm-record-sheet'
import {
  CrmRecordTable,
  type RecordColumn,
  RecordContactCell,
  RecordNameCell,
} from '../records/crm-record-table'
import { useSelectedRecord } from '../records/use-selected-record'
import { CrmCustomerViewTabs } from './crm-customer-view-tabs'
import { NewCustomerOpportunityButton } from './customer-growth-panels'
import {
  BILLING_LABEL,
  CONTRACT_STATUS_LABEL,
  CustomerStatusBadge,
  CustomerStatusControl,
  formatCustomerValue,
  formatProducts,
} from './customer-parts'

type StatusFilter = '' | CrmCustomerStatus

const STATUS_TABS: { value: StatusFilter; label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'ACTIVE', label: 'Ativos' },
  { value: 'INACTIVE', label: 'Inativos' },
]

export function CrmCustomerWorkspace({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const { data, isLoading, error } = useCrmCustomerRecords(workspaceId)
  const { lookups } = useCrmWorkspaceLookups(workspaceId, ['users'])
  const [selectedId, select] = useSelectedRecord()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('')
  const [ownerId, setOwnerId] = useState('')
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [createOpen, setCreateOpen] = useState(false)

  const customers = data?.items ?? []
  const counts = data?.counts ?? { all: 0, active: 0, inactive: 0 }

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return customers.filter((customer) => {
      if (status && customer.status !== status) return false
      if (ownerId && customer.accountOwnerId !== ownerId) return false
      if (!term) return true
      return [
        customer.name,
        customer.companyName,
        customer.email,
        customer.phone,
        ...customer.products,
      ]
        .join(' ')
        .toLowerCase()
        .includes(term)
    })
  }, [customers, search, status, ownerId])

  const ownerName = (customer: CrmCustomerRecordDTO) =>
    customer.accountOwnerName ??
    (customer.accountOwnerId
      ? lookups.maps.users[customer.accountOwnerId]
      : undefined)

  const blocked = useBlockedRows(
    workspaceId,
    visible.map((customer) => ({
      key: customer.id,
      email: customer.email,
      phone: customer.phone,
    })),
  )

  const columns: RecordColumn<CrmCustomerRecordDTO>[] = useMemo(
    () => [
      {
        key: 'name',
        header: 'Nome',
        className: 'min-w-48',
        sortValue: (customer) => customer.name,
        cell: (customer) => (
          <div className='flex items-center gap-2'>
            <RecordNameCell name={customer.name} avatarUrl={customer.avatar} />
            <BlockedBadge check={blocked[customer.id]} />
          </div>
        ),
      },
      {
        key: 'phone',
        header: 'Telefone',
        sortValue: (customer) => customer.phone,
        cell: (customer) => <RecordContactCell primary={customer.phone} />,
      },
      {
        key: 'email',
        header: 'E-mail',
        sortValue: (customer) => customer.email,
        cell: (customer) => <RecordContactCell primary={customer.email} />,
      },
      {
        key: 'company',
        header: 'Empresa',
        sortValue: (customer) => customer.companyName,
        cell: (customer) => customer.companyName ?? '—',
      },
      {
        key: 'status',
        header: 'Status',
        sortValue: (customer) => customer.status,
        cell: (customer) => <CustomerStatusBadge status={customer.status} />,
      },
      {
        key: 'products',
        header: 'Produtos contratados',
        className: 'min-w-44',
        cell: (customer) => formatProducts(customer.products),
      },
      {
        key: 'value',
        header: 'Valor (MRR / total)',
        sortValue: (customer) => customer.totalValue,
        className: 'whitespace-nowrap',
        cell: (customer) =>
          formatCustomerValue(customer.mrr, customer.totalValue),
      },
      {
        key: 'nextDue',
        header: 'Próximo vencimento',
        sortValue: (customer) => customer.nextDueAt,
        className: 'whitespace-nowrap',
        cell: (customer) => formatRecordDate(customer.nextDueAt) ?? '—',
      },
      {
        key: 'owner',
        header: 'Responsável',
        sortValue: (customer) => ownerName(customer),
        cell: (customer) => {
          const name = ownerName(customer)
          return name ? (
            <div className='flex items-center gap-2'>
              <RecordAvatar name={name} className='size-6 text-[10px]' />
              <span className='truncate'>{name}</span>
            </div>
          ) : (
            <span className='text-muted-foreground'>—</span>
          )
        },
      },
      {
        key: 'since',
        header: 'Cliente desde',
        sortValue: (customer) => customer.customerSince,
        className: 'whitespace-nowrap',
        cell: (customer) => formatRecordDate(customer.customerSince) ?? '—',
      },
      {
        key: 'actions',
        header: '',
        className: 'whitespace-nowrap',
        cell: (customer) => (
          <span
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <NewCustomerOpportunityButton
              workspaceId={workspaceId}
              size='xs'
              customer={{
                id: customer.id,
                name: customer.name,
                companyName: customer.companyName,
                accountOwnerName: ownerName(customer) ?? null,
              }}
            />
          </span>
        ),
      },
    ],
    [lookups.maps.users, blocked, workspaceId],
  )

  const selected = customers.find((customer) => customer.id === selectedId)

  return (
    <>
      <CreateCustomerDialog
        workspaceId={workspaceId}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => {
          setCreateOpen(false)
          select(id)
        }}
      />
      <CrmRecordTable
        title='Clientes'
        total={visible.length}
        rows={visible}
        columns={columns}
        selectedId={selectedId}
        onSelect={select}
        search={search}
        onSearch={setSearch}
        searchPlaceholder='Buscar clientes…'
        isLoading={isLoading}
        emptyLabel={
          error
            ? `Não foi possível carregar os clientes. ${error.message}`
            : customers.length === 0
              ? 'Você ainda não tem clientes. Um lead ganho vira cliente aqui.'
              : 'Nenhum cliente encontrado.'
        }
        onNew={() => setCreateOpen(true)}
        newLabel='Novo cliente'
        checked={checked}
        onCheckedChange={setChecked}
        onClearFilters={() => {
          setSearch('')
          setOwnerId('')
        }}
        activeFilters={ownerId ? 1 : 0}
        filters={
          <RecordFilter
            label='Responsável'
            value={ownerId}
            onChange={setOwnerId}
            options={lookups.options.users}
          />
        }
        options={
          <>
            <CrmCustomerViewTabs slug={slug} active='customers' />
            <fieldset
              aria-label='Status do cliente'
              className='flex items-center gap-1 min-w-0 border-0 p-0 m-0'
            >
              {STATUS_TABS.map((tab) => {
                const count =
                  tab.value === ''
                    ? counts.all
                    : tab.value === 'ACTIVE'
                      ? counts.active
                      : counts.inactive
                return (
                  <button
                    key={tab.label}
                    type='button'
                    aria-pressed={status === tab.value}
                    onClick={() => setStatus(tab.value)}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-sm transition-colors hover:bg-muted',
                      status === tab.value && 'bg-muted font-medium',
                    )}
                  >
                    {tab.label}{' '}
                    <span className='font-mono text-[11px] text-muted-foreground'>
                      {count}
                    </span>
                  </button>
                )
              })}
            </fieldset>
          </>
        }
      />
      {selected ? (
        <CustomerSheet
          key={selected.id}
          workspaceId={workspaceId}
          slug={slug}
          customer={selected}
          ownerName={ownerName(selected)}
          onClose={() => select(null)}
        />
      ) : null}
    </>
  )
}

export function CustomerSheet({
  workspaceId,
  slug,
  customer,
  ownerName,
  onClose,
}: {
  workspaceId: string
  slug: string
  customer: CrmCustomerRecordDTO
  ownerName?: string
  onClose: () => void
}) {
  const detail = useCrmCustomerRecord(workspaceId, customer.id)
  const contracts = detail.data?.contracts ?? []

  const activities = [
    {
      id: 'status',
      at: customer.statusChangedAt,
      icon: Calendar01Icon,
      title: customer.status === 'ACTIVE' ? 'Cliente ativo' : 'Cliente inativo',
      detail: customer.statusReason,
    },
    ...contracts.map((contract) => ({
      id: contract.id,
      at: contract.createdAt,
      icon: Calendar01Icon,
      title: contract.name,
      detail: `${BILLING_LABEL[contract.billingType]} · ${CONTRACT_STATUS_LABEL[contract.status]}`,
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())

  return (
    <CrmRecordSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title='Detalhe do cliente'
      fullHref={`/${slug}/crm/customers/${customer.id}`}
      name={customer.name}
      subtitle={customer.companyName ?? customer.email}
      avatarUrl={customer.avatar}
      actions={[
        {
          label: 'WhatsApp',
          icon: WhatsappIcon,
          tone: 'green',
          element: (
            <WhatsAppButton
              workspaceId={workspaceId}
              slug={slug}
              target={{ phone: customer.phone ?? '', name: customer.name }}
              hasPhone={Boolean(customer.phone)}
              variant='icon'
            />
          ),
        },
        {
          label: 'E-mail',
          icon: Mail01Icon,
          tone: 'blue',
          href: customer.email ? `mailto:${customer.email}` : undefined,
        },
        {
          label: 'Ligar',
          icon: TelephoneIcon,
          tone: 'green',
          element: (
            <CallButton
              workspaceId={workspaceId}
              slug={slug}
              target={{ phone: customer.phone ?? '', name: customer.name }}
              hasPhone={Boolean(customer.phone)}
              variant='icon'
            />
          ),
        },
      ]}
      facts={[
        {
          label: 'Status',
          value: customer.status === 'ACTIVE' ? 'Ativo' : 'Inativo',
        },
        { label: 'Responsável', value: ownerName },
        { label: 'Empresa', value: customer.companyName },
        {
          label: 'Cliente desde',
          value: formatRecordDate(customer.customerSince),
        },
        {
          label: 'Valor (MRR / total)',
          value: formatCustomerValue(customer.mrr, customer.totalValue),
        },
        {
          label: 'Próximo vencimento',
          value: formatRecordDate(customer.nextDueAt),
        },
        { label: 'Produtos contratados', value: customer.products.join(', ') },
      ]}
      extra={
        <div className='mx-5 mb-4 flex items-center justify-between gap-3 rounded-md border p-3'>
          <div className='min-w-0 text-sm'>
            <p className='font-medium'>
              {customer.activeContracts}{' '}
              {customer.activeContracts === 1
                ? 'contrato ativo'
                : 'contratos ativos'}
            </p>
            {customer.statusReason ? (
              <p className='truncate text-muted-foreground text-xs'>
                {customer.statusReason}
              </p>
            ) : null}
          </div>
          <div className='flex shrink-0 flex-col gap-2'>
            <CustomerStatusControl
              workspaceId={workspaceId}
              customerId={customer.id}
              status={customer.status}
            />
            <NewCustomerOpportunityButton
              workspaceId={workspaceId}
              customer={{
                id: customer.id,
                name: customer.name,
                companyName: customer.companyName,
                accountOwnerName: ownerName ?? null,
              }}
            />
          </div>
        </div>
      }
      activities={activities}
      notes={[]}
      noteTotal={0}
    />
  )
}

function CreateCustomerDialog({
  workspaceId,
  open,
  onClose,
  onCreated,
}: {
  workspaceId: string
  open: boolean
  onClose: () => void
  onCreated: (id: string) => void
}) {
  const { lookups } = useCrmWorkspaceLookups(workspaceId, [
    'people',
    'companies',
  ])
  const create = useCreateCrmCustomer(workspaceId)
  const [personId, setPersonId] = useState('')
  const [companyId, setCompanyId] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!personId && !companyId) return
    try {
      const created = await create.mutateAsync({
        personId: personId || undefined,
        companyId: companyId || undefined,
      })
      setPersonId('')
      setCompanyId('')
      onCreated(created.id)
    } catch (error) {
      notify.error(error)
    }
  }

  const selectClass =
    'h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring'

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogTitle>Novo cliente</DialogTitle>
        <form onSubmit={submit} className='mt-2 flex flex-col gap-3'>
          <select
            aria-label='Contato'
            className={selectClass}
            value={personId}
            onChange={(event) => setPersonId(event.target.value)}
          >
            <option value=''>Contato (opcional)</option>
            {lookups.options.people.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            aria-label='Empresa'
            className={selectClass}
            value={companyId}
            onChange={(event) => setCompanyId(event.target.value)}
          >
            <option value=''>Empresa (opcional)</option>
            {lookups.options.companies.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <p className='text-muted-foreground text-xs'>
            Escolha o contato, a empresa ou os dois.
          </p>
          <div className='flex justify-end gap-2'>
            <Button type='button' variant='ghost' onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type='submit'
              disabled={create.isPending || (!personId && !companyId)}
            >
              Criar cliente
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
