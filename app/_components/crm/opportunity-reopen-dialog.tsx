'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/lib/notify'
import { isApiErrorCode } from '@/src/hooks/_fetch'
import { useReopenOpportunity } from '@/src/hooks/use-crm-opportunity-actions'

/**
 * "Reabrir" a lost opportunity: asks for the reason, moves it back to the
 * funnel's first open stage and keeps the loss in the history. When the lead
 * already has an open opportunity for the same product, offers to reopen
 * anyway.
 */
export function OpportunityReopenDialog({
  workspaceId,
  opportunityId,
  opportunityName,
  open,
  onOpenChange,
  onReopened,
}: {
  workspaceId: string
  opportunityId: string
  opportunityName: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onReopened?: () => void
}) {
  const [reason, setReason] = useState('')
  const [duplicate, setDuplicate] = useState(false)
  const reopen = useReopenOpportunity(workspaceId)

  function submit(allowDuplicateProduct: boolean) {
    reopen.mutate(
      {
        opportunityId,
        reason: reason.trim(),
        ...(allowDuplicateProduct ? { allowDuplicateProduct } : {}),
      },
      {
        onSuccess: () => {
          notify.success('Oportunidade reaberta')
          setReason('')
          setDuplicate(false)
          onOpenChange(false)
          onReopened?.()
        },
        onError: (error) => {
          if (isApiErrorCode(error, 'CRM_OPPORTUNITY_DUPLICATE_PRODUCT')) {
            setDuplicate(true)
            return
          }
          notify.error(error, 'Erro ao reabrir a oportunidade')
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reabrir oportunidade</DialogTitle>
          <DialogDescription>
            {`"${opportunityName}" volta para a primeira etapa aberta do funil. O motivo da perda fica no histórico.`}
          </DialogDescription>
        </DialogHeader>
        <div className='grid gap-1.5'>
          <Label htmlFor='reopen-reason'>Motivo da reabertura</Label>
          <Textarea
            id='reopen-reason'
            value={reason}
            maxLength={1000}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
        {duplicate ? (
          <p role='alert' className='text-sm text-amber-600'>
            Este lead já tem uma oportunidade em aberto para este produto.
            Reabrir mesmo assim?
          </p>
        ) : null}
        <DialogFooter>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!reason.trim() || reopen.isPending}
            onClick={() => submit(duplicate)}
          >
            {duplicate ? 'Reabrir mesmo assim' : 'Reabrir'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
