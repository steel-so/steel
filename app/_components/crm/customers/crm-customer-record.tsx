'use client'

import {
  CallButton,
  WhatsAppButton,
} from '@/app/_components/contact-actions/contact-buttons'
import {
  CheckmarkCircle02Icon,
  Mail01Icon,
  Money03Icon,
  Package01Icon,
  TelephoneIcon,
  WhatsappIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { type FormEvent, useState } from 'react'
import { CrmMetricCard } from '@/app/_components/crm/section/crm-metric-card'
import {
  CrmRecordEmpty,
  CrmRecordFields,
  CrmRecordRow,
  CrmRecordShell,
} from '@/app/_components/crm/section/crm-record-shell'
import { CrmTimeline } from '@/app/_components/crm/timeline/crm-timeline'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { notify } from '@/lib/notify'
import {
  useCreateCrmCustomerContract,
  useCrmCustomerRecord,
  useDeleteCrmCustomerContract,
  useUpdateCrmCustomerContract,
} from '@/src/hooks/use-crm-customer-records'
import { useCrmLeadRecord } from '@/src/hooks/use-crm-lead-record'
import { useCrmWorkspaceLookups } from '@/src/hooks/use-crm-workspace-lookups'
import { CRM_RENEWAL_STATUS_LABELS } from '@/src/lib/crm-customer-renewals'
import type {
  CrmCustomerBillingType,
  CrmCustomerContractDTO,
  CrmCustomerContractStatus,
} from '@/src/schemas/crm-customer-record.schema'
import {
  formatBrl,
  formatRecordDate,
  formatRecordDateTime,
} from '../records/crm-record-format'
import {
  CustomerOpportunitiesTab,
  ExpansionPanel,
  NewCustomerOpportunityButton,
} from './customer-growth-panels'
import {
  BILLING_LABEL,
  CONTRACT_STATUS_LABEL,
  CustomerStatusBadge,
  CustomerStatusControl,
  formatCustomerValue,
} from './customer-parts'

const CHANNEL_LABELS = {
  PHONE: 'Telefone',
  WHATSAPP: 'WhatsApp',
  EMAIL: 'E-mail',
  MEETING: 'Reunião',
  OTHER: 'Outro',
} as const

const selectClass =
  'h-9 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring'

export function CrmCustomerRecord({
  workspaceId,
  slug,
  customerId,
}: {
  workspaceId: string
  slug: string
  customerId: string
}) {
  const query = useCrmCustomerRecord(workspaceId, customerId)
  const { lookups } = useCrmWorkspaceLookups(workspaceId, ['users'])
  const base = `/${slug}/crm`

  if (query.isLoading) {
    return (
      <div className='space-y-4 p-8'>
        <Skeleton className='h-10 w-72' />
        <Skeleton className='h-40 w-full' />
      </div>
    )
  }
  const customer = query.data
  if (!customer) {
    return (
      <div className='p-8'>
        <CrmRecordEmpty>
          {query.error instanceof Error
            ? query.error.message
            : 'Cliente não encontrado.'}
        </CrmRecordEmpty>
      </div>
    )
  }

  const owner =
    customer.accountOwnerName ??
    (customer.accountOwnerId
      ? lookups.maps.users[customer.accountOwnerId]
      : undefined)

  return (
    <CrmRecordShell
      backHref={`${base}/customers`}
      backLabel='Clientes'
      name={customer.name}
      subtitle={customer.companyName}
      avatarUrl={customer.avatar}
      badge={<CustomerStatusBadge status={customer.status} />}
      lastActivity={formatRecordDateTime(customer.lastActivityAt)}
      actions={[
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
      ]}
      meta={
        <div className='flex flex-wrap items-center gap-3'>
          <span>Cliente desde {formatRecordDate(customer.customerSince)}</span>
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
              accountOwnerName: owner ?? null,
            }}
          />
        </div>
      }
      info={
        <CrmRecordFields
          fields={[
            {
              label: 'Status',
              value: customer.status === 'ACTIVE' ? 'Ativo' : 'Inativo',
            },
            { label: 'Motivo', value: customer.statusReason },
            { label: 'Responsável', value: owner },
            { label: 'Empresa', value: customer.companyName },
            { label: 'E-mail', value: customer.email },
            { label: 'Telefone', value: customer.phone },
            {
              label: 'Cliente desde',
              value: formatRecordDate(customer.customerSince),
            },
          ]}
        />
      }
      activity={
        <p className='text-muted-foreground text-sm'>
          O histórico completo do lead de origem está na aba "Histórico do
          lead".
        </p>
      }
      tabs={[
        {
          id: 'overview',
          label: 'Visão geral',
          content: (
            <div className='space-y-5'>
              <div className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
                <CrmMetricCard
                  icon={Package01Icon}
                  label='Contratos ativos'
                  value={customer.activeContracts}
                  hint={customer.products.join(', ') || undefined}
                />
                <CrmMetricCard
                  icon={Money03Icon}
                  label='MRR'
                  value={formatBrl(customer.mrr) ?? '—'}
                  hint={`${formatBrl(customer.totalValue)} no total`}
                />
                <CrmMetricCard
                  icon={CheckmarkCircle02Icon}
                  label='Próximo vencimento'
                  value={formatRecordDate(customer.nextDueAt) ?? '—'}
                />
              </div>
              <ExpansionPanel
                workspaceId={workspaceId}
                customerId={customer.id}
              />
              {customer.sourceLead ? (
                <div className='space-y-2'>
                  <h3 className='font-heading font-semibold text-sm'>
                    Lead de origem
                  </h3>
                  <CrmRecordRow
                    title={customer.sourceLead.name}
                    description={
                      customer.sourceLead.closedAt
                        ? `Fechado em ${formatRecordDate(customer.sourceLead.closedAt)}`
                        : undefined
                    }
                    trailing='Ver lead'
                    href={`${base}/leads/${customer.sourceLead.id}`}
                  />
                </div>
              ) : null}
            </div>
          ),
        },
        {
          id: 'contracts',
          label: 'Contratos',
          count: customer.contracts.length,
          content: (
            <ContractsTab
              workspaceId={workspaceId}
              customerId={customer.id}
              contracts={customer.contracts}
            />
          ),
        },
        {
          id: 'opportunities',
          label: 'Oportunidades',
          content: (
            <CustomerOpportunitiesTab
              workspaceId={workspaceId}
              slug={slug}
              customer={{
                id: customer.id,
                name: customer.name,
                companyName: customer.companyName,
                accountOwnerName: owner ?? null,
              }}
            />
          ),
        },
        {
          id: 'lead-history',
          label: 'Histórico do lead',
          content: customer.sourceLead ? (
            <LeadHistory
              workspaceId={workspaceId}
              leadId={customer.sourceLead.id}
              leadHref={`${base}/leads/${customer.sourceLead.id}`}
            />
          ) : (
            <CrmRecordEmpty>Este cliente não veio de um lead.</CrmRecordEmpty>
          ),
        },
        {
          id: 'history',
          label: 'Histórico',
          content: (
            <CrmTimeline
              workspaceId={workspaceId}
              workspaceSlug={slug}
              entity={{
                type: 'CUSTOMER',
                id: customer.personId ?? customer.companyId ?? customer.id,
                kind: customer.personId ? 'PERSON' : 'COMPANY',
              }}
            />
          ),
        },
      ]}
    />
  )
}

/** Read-only: what the lead went through before becoming a customer. */
function LeadHistory({
  workspaceId,
  leadId,
  leadHref,
}: {
  workspaceId: string
  leadId: string
  leadHref: string
}) {
  const { attempts, meetings } = useCrmLeadRecord(workspaceId, leadId)

  const history = [
    ...(attempts.data ?? []).map((item) => ({
      id: item.id,
      at: item.occurredAt,
      title: `${CHANNEL_LABELS[item.channel]} com ${item.contactedWith}`,
      detail:
        item.outcome === 'REACHED'
          ? 'Conseguiu falar'
          : 'Tentativa sem retorno',
    })),
    ...(meetings.data ?? []).map((item) => ({
      id: item.id,
      at: item.scheduledAt,
      title: `Reunião ${item.format === 'ONLINE' ? 'online' : 'presencial'}`,
      detail: item.identifiedNeed,
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())

  return (
    <div className='space-y-3'>
      <div className='flex items-center justify-between gap-3'>
        <p className='text-muted-foreground text-sm'>
          Somente leitura. O lead continua com todo o seu histórico.
        </p>
        <Link
          href={leadHref}
          className='font-medium text-primary text-sm hover:underline'
        >
          Abrir o lead
        </Link>
      </div>
      {history.length === 0 ? (
        <CrmRecordEmpty>Nenhum contato registrado no lead.</CrmRecordEmpty>
      ) : (
        <ol className='space-y-4'>
          {history.map((item) => (
            <li key={item.id} className='space-y-0.5'>
              <p className='font-medium text-sm'>{item.title}</p>
              <p className='text-muted-foreground text-xs'>{item.detail}</p>
              <p className='text-muted-foreground text-xs'>
                {formatRecordDateTime(item.at)}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function ContractsTab({
  workspaceId,
  customerId,
  contracts,
}: {
  workspaceId: string
  customerId: string
  contracts: CrmCustomerContractDTO[]
}) {
  const create = useCreateCrmCustomerContract(workspaceId, customerId)
  const update = useUpdateCrmCustomerContract(workspaceId, customerId)
  const remove = useDeleteCrmCustomerContract(workspaceId, customerId)
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const [billing, setBilling] = useState<CrmCustomerBillingType>('MONTHLY')
  const [renewal, setRenewal] = useState('')

  async function add(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    try {
      await create.mutateAsync({
        name: name.trim(),
        value: Number(value.replace(',', '.')) || 0,
        billingType: billing,
        renewalDate: renewal ? new Date(`${renewal}T12:00:00`) : undefined,
        autoRenew: billing !== 'ONE_TIME',
      })
      setName('')
      setValue('')
      setRenewal('')
      notify.success('Contrato adicionado')
    } catch (error) {
      notify.error(error)
    }
  }

  async function changeStatus(
    contractId: string,
    status: CrmCustomerContractStatus,
  ) {
    try {
      await update.mutateAsync({ contractId, data: { status } })
    } catch (error) {
      notify.error(error)
    }
  }

  async function drop(contractId: string) {
    try {
      await remove.mutateAsync(contractId)
    } catch (error) {
      notify.error(error)
    }
  }

  return (
    <div className='space-y-5'>
      <form onSubmit={add} className='flex flex-wrap items-end gap-2'>
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder='Produto ou plano'
          aria-label='Produto ou plano'
          className='min-w-48 flex-1'
        />
        <Input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder='Valor'
          aria-label='Valor do contrato'
          inputMode='decimal'
          className='w-28'
        />
        <select
          aria-label='Cobrança'
          className={selectClass}
          value={billing}
          onChange={(event) =>
            setBilling(event.target.value as CrmCustomerBillingType)
          }
        >
          {Object.entries(BILLING_LABEL).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <Input
          type='date'
          value={renewal}
          onChange={(event) => setRenewal(event.target.value)}
          aria-label='Próximo vencimento'
          className='w-40'
        />
        <Button
          type='submit'
          size='sm'
          disabled={create.isPending || !name.trim()}
        >
          Adicionar contrato
        </Button>
      </form>

      {contracts.length === 0 ? (
        <CrmRecordEmpty>Nenhum contrato registrado.</CrmRecordEmpty>
      ) : (
        <ul className='divide-y rounded-lg border'>
          {contracts.map((contract) => (
            <li
              key={contract.id}
              className='flex flex-wrap items-center gap-3 px-3 py-2.5'
            >
              <div className='min-w-0 flex-1'>
                <p className='truncate font-medium text-sm'>{contract.name}</p>
                <p className='text-muted-foreground text-xs'>
                  {BILLING_LABEL[contract.billingType]} ·{' '}
                  {formatBrl(contract.value)}
                  {contract.dueAt
                    ? ` · vence em ${formatRecordDate(contract.dueAt)}`
                    : ''}
                  {contract.dueAt
                    ? ` · renovação: ${CRM_RENEWAL_STATUS_LABELS[contract.renewalStatus].toLowerCase()}`
                    : ''}
                </p>
              </div>
              <select
                aria-label={`Status de ${contract.name}`}
                className={selectClass}
                value={contract.status}
                onChange={(event) =>
                  void changeStatus(
                    contract.id,
                    event.target.value as CrmCustomerContractStatus,
                  )
                }
              >
                {Object.entries(CONTRACT_STATUS_LABEL).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <Button
                variant='ghost'
                size='sm'
                onClick={() => void drop(contract.id)}
                disabled={remove.isPending}
              >
                Remover
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className='text-muted-foreground text-xs'>
        {formatCustomerValue(
          contracts
            .filter((c) => c.status === 'ACTIVE')
            .reduce((sum, c) => {
              if (c.billingType === 'MONTHLY') return sum + c.value
              if (c.billingType === 'YEARLY') return sum + c.value / 12
              return sum
            }, 0),
          contracts
            .filter((c) => c.status === 'ACTIVE')
            .reduce((sum, c) => sum + c.value, 0),
        )}{' '}
        em contratos ativos (MRR / total).
      </p>
    </div>
  )
}
