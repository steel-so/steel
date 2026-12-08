'use client'

import Link from 'next/link'
import { type FormEvent, useState } from 'react'
import { CrmRecordEmpty } from '@/app/_components/crm/section/crm-record-shell'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { notify } from '@/lib/notify'
import {
  useCreateCrmCustomerOpportunity,
  useCrmCustomerOpportunities,
  useCrmCustomerRecommendations,
} from '@/src/hooks/use-crm-customer-growth'
import { useCrmCustomerRecord } from '@/src/hooks/use-crm-customer-records'
import { PRODUCT_RELATION_LABELS } from '@/src/lib/crm-customer-recommendations'
import {
  CRM_OPPORTUNITY_KIND_LABELS,
  CRM_OPPORTUNITY_KINDS,
  type CrmOpportunityKindValue,
  customerOpportunityName,
} from '@/src/lib/crm-opportunity-kind'
import { useCatalogItems } from '../product-service-picker'
import { formatBrl, formatRecordDate } from '../records/crm-record-format'

const selectClass =
  'h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring'

const STAGE_CATEGORY_LABEL = {
  OPEN: 'Em aberto',
  WON: 'Ganha',
  LOST: 'Perdida',
} as const

export interface NewOpportunityCustomer {
  id: string
  name: string
  accountOwnerName?: string | null
  companyName?: string | null
}

/**
 * "Nova oportunidade" for an existing customer: the company, contact and
 * account owner come from the customer; the deal needs only a kind (and a
 * product, except for a renewal, which picks the contract).
 */
export function NewCustomerOpportunityDialog({
  workspaceId,
  customer,
  initialKind = 'UPSELL',
  onClose,
}: {
  workspaceId: string
  customer: NewOpportunityCustomer
  initialKind?: CrmOpportunityKindValue
  onClose: () => void
}) {
  const detail = useCrmCustomerRecord(workspaceId, customer.id)
  const { items: catalog } = useCatalogItems(workspaceId)
  const create = useCreateCrmCustomerOpportunity(workspaceId, customer.id)
  const [kind, setKind] = useState<CrmOpportunityKindValue>(initialKind)
  const [productId, setProductId] = useState('')
  const [contractId, setContractId] = useState('')
  const [name, setName] = useState('')

  const contracts = (detail.data?.contracts ?? []).filter(
    (contract) => contract.status === 'ACTIVE' || contract.status === 'EXPIRED',
  )
  const product = catalog.find((item) => item.id === productId)
  const proposedName = customerOpportunityName(
    kind,
    customer.name,
    product?.name,
  )
  const needsProduct = kind === 'UPSELL' || kind === 'CROSS_SELL'
  const needsContract = kind === 'RENEWAL'
  const canSubmit =
    (!needsProduct || !!productId) && (!needsContract || contracts.length > 0)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!canSubmit) return
    try {
      await create.mutateAsync({
        kind,
        name: name.trim() || undefined,
        productId: productId || undefined,
        contractId: needsContract && contractId ? contractId : undefined,
      })
      notify.success('Oportunidade criada')
      onClose()
    } catch (error) {
      notify.error(error)
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogTitle>Nova oportunidade</DialogTitle>
        <form onSubmit={submit} className='mt-2 flex flex-col gap-3'>
          <p className='text-muted-foreground text-xs'>
            {customer.name}
            {customer.companyName ? ` · ${customer.companyName}` : ''} ·
            Responsável: {customer.accountOwnerName ?? 'definido pela carteira'}
          </p>
          <select
            aria-label='Tipo da oportunidade'
            className={selectClass}
            value={kind}
            onChange={(event) =>
              setKind(event.target.value as CrmOpportunityKindValue)
            }
          >
            {CRM_OPPORTUNITY_KINDS.map((value) => (
              <option key={value} value={value}>
                {CRM_OPPORTUNITY_KIND_LABELS[value]}
              </option>
            ))}
          </select>
          {needsContract ? (
            <select
              aria-label='Contrato a renovar'
              className={selectClass}
              value={contractId}
              onChange={(event) => setContractId(event.target.value)}
            >
              <option value=''>Contrato mais próximo do vencimento</option>
              {contracts.map((contract) => (
                <option key={contract.id} value={contract.id}>
                  {contract.name}
                  {contract.dueAt
                    ? ` · vence em ${formatRecordDate(contract.dueAt)}`
                    : ''}
                </option>
              ))}
            </select>
          ) : (
            <select
              aria-label='Produto'
              className={selectClass}
              value={productId}
              onChange={(event) => setProductId(event.target.value)}
            >
              <option value=''>
                {needsProduct ? 'Escolha o produto' : 'Produto (opcional)'}
              </option>
              {catalog.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          )}
          <Input
            aria-label='Nome da oportunidade'
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={proposedName}
          />
          <div className='flex justify-end gap-2'>
            <Button type='button' variant='ghost' onClick={onClose}>
              Cancelar
            </Button>
            <Button type='submit' disabled={create.isPending || !canSubmit}>
              Criar oportunidade
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Button that opens the "Nova oportunidade" dialog for a customer. */
export function NewCustomerOpportunityButton({
  workspaceId,
  customer,
  size = 'sm',
}: {
  workspaceId: string
  customer: NewOpportunityCustomer
  size?: 'sm' | 'xs' | 'default'
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant='outline' size={size} onClick={() => setOpen(true)}>
        Nova oportunidade
      </Button>
      {open ? (
        <NewCustomerOpportunityDialog
          workspaceId={workspaceId}
          customer={customer}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  )
}

/** Every deal of the customer, whatever its kind, with what it is worth. */
export function CustomerOpportunitiesTab({
  workspaceId,
  slug,
  customer,
}: {
  workspaceId: string
  slug: string
  customer: NewOpportunityCustomer
}) {
  const { data, isLoading } = useCrmCustomerOpportunities(
    workspaceId,
    customer.id,
  )

  if (isLoading) return <Skeleton className='h-24 w-full' />
  const items = data?.items ?? []
  const totals = data?.totals

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <p className='text-sm'>
          <span className='font-medium'>{totals?.count ?? 0}</span>{' '}
          oportunidades ·{' '}
          <span data-testid='opportunities-open-value'>
            {formatBrl(totals?.openValue ?? 0)}
          </span>{' '}
          em aberto ·{' '}
          <span data-testid='opportunities-won-value'>
            {formatBrl(totals?.wonValue ?? 0)}
          </span>{' '}
          ganhas
        </p>
        <NewCustomerOpportunityButton
          workspaceId={workspaceId}
          customer={customer}
        />
      </div>
      {items.length === 0 ? (
        <CrmRecordEmpty>Nenhuma oportunidade para este cliente.</CrmRecordEmpty>
      ) : (
        <ul className='divide-y rounded-lg border'>
          {items.map((item) => (
            <li
              key={item.id}
              className='flex flex-wrap items-center gap-3 px-3 py-2.5'
            >
              <div className='min-w-0 flex-1'>
                <Link
                  href={`/${slug}/crm/opportunities?record=${item.id}`}
                  className='truncate font-medium text-sm hover:underline'
                >
                  {item.name}
                </Link>
                <p className='text-muted-foreground text-xs'>
                  {CRM_OPPORTUNITY_KIND_LABELS[item.kind]} · {item.stageName} ·{' '}
                  {STAGE_CATEGORY_LABEL[item.stageCategory]}
                  {item.ownerName ? ` · ${item.ownerName}` : ''}
                </p>
              </div>
              <span className='text-sm tabular-nums'>
                {formatBrl(item.amount ?? 0)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * "Oportunidades de expansão": products the customer does not have yet, from
 * the manager's relations and from what similar customers bought. One click
 * opens the deal with the product and its price-list price.
 */
export function ExpansionPanel({
  workspaceId,
  customerId,
}: {
  workspaceId: string
  customerId: string
}) {
  const { data, isLoading } = useCrmCustomerRecommendations(
    workspaceId,
    customerId,
  )
  const create = useCreateCrmCustomerOpportunity(workspaceId, customerId)
  const [pending, setPending] = useState<string | null>(null)

  async function open(productId: string, kind: 'UPSELL' | 'CROSS_SELL') {
    setPending(productId)
    try {
      await create.mutateAsync({ kind, productId })
      notify.success('Oportunidade criada')
    } catch (error) {
      notify.error(error)
    } finally {
      setPending(null)
    }
  }

  return (
    <section className='space-y-2' aria-label='Oportunidades de expansão'>
      <h3 className='font-heading font-semibold text-sm'>
        Oportunidades de expansão
      </h3>
      {isLoading ? (
        <Skeleton className='h-16 w-full' />
      ) : !data || data.length === 0 ? (
        <CrmRecordEmpty>
          Nenhuma sugestão por enquanto. Defina relações entre produtos em CRM
          &gt; Produtos.
        </CrmRecordEmpty>
      ) : (
        <ul className='divide-y rounded-lg border'>
          {data.map((item) => (
            <li
              key={item.productId}
              className='flex flex-wrap items-center gap-3 px-3 py-2.5'
            >
              <div className='min-w-0 flex-1'>
                <p className='truncate font-medium text-sm'>{item.name}</p>
                <p className='text-muted-foreground text-xs'>
                  {PRODUCT_RELATION_LABELS[item.relation]} · {item.reason}
                  {item.note ? ` · ${item.note}` : ''}
                </p>
              </div>
              <span className='text-sm tabular-nums'>
                {formatBrl(item.unitPrice)}
              </span>
              <Button
                size='sm'
                variant='outline'
                disabled={pending !== null}
                onClick={() => void open(item.productId, item.kind)}
              >
                Criar oportunidade
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
