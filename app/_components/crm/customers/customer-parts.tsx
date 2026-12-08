'use client'

import { type FormEvent, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { useSetCrmCustomerStatus } from '@/src/hooks/use-crm-customer-records'
import type {
  CrmCustomerBillingType,
  CrmCustomerContractStatus,
  CrmCustomerStatus,
} from '@/src/schemas/crm-customer-record.schema'
import { formatBrl } from '../records/crm-record-format'

export const CUSTOMER_STATUS_LABEL: Record<CrmCustomerStatus, string> = {
  ACTIVE: 'Ativo',
  INACTIVE: 'Inativo',
}

export const CONTRACT_STATUS_LABEL: Record<CrmCustomerContractStatus, string> =
  {
    ACTIVE: 'Ativo',
    EXPIRED: 'Expirado',
    CANCELED: 'Cancelado',
    RENEWED: 'Renovado',
  }

export const BILLING_LABEL: Record<CrmCustomerBillingType, string> = {
  ONE_TIME: 'Pontual',
  MONTHLY: 'Mensal',
  YEARLY: 'Anual',
}

export function CustomerStatusBadge({ status }: { status: CrmCustomerStatus }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 font-medium text-xs',
        status === 'ACTIVE'
          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
          : 'bg-muted text-muted-foreground',
      )}
    >
      {CUSTOMER_STATUS_LABEL[status]}
    </span>
  )
}

/** "R$ 120,00 / R$ 450,00": MRR first, then the total of the active contracts. */
export function formatCustomerValue(mrr: number, total: number): string {
  if (total === 0) return '—'
  return `${formatBrl(mrr)} / ${formatBrl(total)}`
}

/** Product names for a table cell; the rest folds into "+N". */
export function formatProducts(products: string[], max = 2): string {
  if (products.length === 0) return '—'
  const shown = products.slice(0, max).join(', ')
  return products.length > max ? `${shown} +${products.length - max}` : shown
}

/**
 * Manual status toggle. Inactivating asks for a reason; reactivating is
 * immediate.
 */
export function CustomerStatusControl({
  workspaceId,
  customerId,
  status,
  size = 'sm',
}: {
  workspaceId: string
  customerId: string
  status: CrmCustomerStatus
  size?: 'sm' | 'default'
}) {
  const mutation = useSetCrmCustomerStatus(workspaceId, customerId)
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')

  async function change(next: CrmCustomerStatus, why?: string) {
    try {
      await mutation.mutateAsync({ status: next, reason: why })
      notify.success(
        next === 'ACTIVE' ? 'Cliente reativado' : 'Cliente inativado',
      )
      setOpen(false)
      setReason('')
    } catch (error) {
      notify.error(error)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (reason.trim()) void change('INACTIVE', reason.trim())
  }

  return (
    <>
      <Button
        variant='outline'
        size={size}
        disabled={mutation.isPending}
        onClick={() =>
          status === 'ACTIVE' ? setOpen(true) : void change('ACTIVE')
        }
      >
        {status === 'ACTIVE' ? 'Inativar cliente' : 'Reativar cliente'}
      </Button>
      <Dialog open={open} onOpenChange={(next) => !next && setOpen(false)}>
        <DialogContent>
          <DialogTitle>Inativar cliente</DialogTitle>
          <form onSubmit={submit} className='mt-2 flex flex-col gap-3'>
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder='Motivo (ex.: cancelou o plano)'
              aria-label='Motivo'
              rows={3}
              required
            />
            <div className='flex justify-end gap-2'>
              <Button
                type='button'
                variant='ghost'
                onClick={() => setOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type='submit'
                disabled={mutation.isPending || !reason.trim()}
              >
                Inativar
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
