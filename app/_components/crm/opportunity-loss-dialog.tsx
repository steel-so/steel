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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  CRM_LOSS_REASON_WITH_RESUME_DATE,
  CRM_OPPORTUNITY_LOSS_REASON_OPTIONS,
  type CrmOpportunityLossReasonValue,
} from '@/src/lib/crm-opportunity-loss-reason'

export interface OpportunityLossInput {
  lossReason: CrmOpportunityLossReasonValue
  lossDetail?: string
  lossResumeAt?: string
}

/**
 * Asks why the deal was lost whenever an opportunity lands in a LOST stage
 * (table, kanban or record page), or a lead is moved to "Venda perdida". The
 * resume date only shows for "Projeto adiado".
 */
export function OpportunityLossDialog({
  open,
  stageName,
  subject = 'a oportunidade',
  onConfirm,
  onCancel,
}: {
  open: boolean
  stageName?: string
  /** What is being moved, with its article: "a oportunidade" or "o lead". */
  subject?: string
  onConfirm: (input: OpportunityLossInput) => void
  onCancel: () => void
}) {
  const [reason, setReason] = useState<CrmOpportunityLossReasonValue | ''>('')
  const [detail, setDetail] = useState('')
  const [resumeAt, setResumeAt] = useState('')

  function submit() {
    if (!reason) return
    onConfirm({
      lossReason: reason,
      ...(detail.trim() ? { lossDetail: detail.trim() } : {}),
      ...(reason === CRM_LOSS_REASON_WITH_RESUME_DATE && resumeAt
        ? { lossResumeAt: resumeAt }
        : {}),
    })
    setReason('')
    setDetail('')
    setResumeAt('')
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Motivo da perda</DialogTitle>
          <DialogDescription>
            {stageName
              ? `Para mover ${subject} para "${stageName}", conte por que o negócio foi perdido.`
              : 'Conte por que o negócio foi perdido.'}
          </DialogDescription>
        </DialogHeader>
        <div className='grid gap-4'>
          <div className='grid gap-1.5'>
            <Label htmlFor='loss-reason'>Motivo</Label>
            <select
              id='loss-reason'
              value={reason}
              onChange={(event) =>
                setReason(event.target.value as CrmOpportunityLossReasonValue)
              }
              className='h-9 rounded-md border bg-background px-3 text-sm'
            >
              <option value=''>Selecione um motivo</option>
              {CRM_OPPORTUNITY_LOSS_REASON_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          {reason === CRM_LOSS_REASON_WITH_RESUME_DATE ? (
            <div className='grid gap-1.5'>
              <Label htmlFor='loss-resume'>Data de retomada (opcional)</Label>
              <Input
                id='loss-resume'
                type='date'
                value={resumeAt}
                onChange={(event) => setResumeAt(event.target.value)}
              />
            </div>
          ) : null}
          <div className='grid gap-1.5'>
            <Label htmlFor='loss-detail'>Detalhes (opcional)</Label>
            <Textarea
              id='loss-detail'
              value={detail}
              maxLength={1000}
              onChange={(event) => setDetail(event.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant='outline' onClick={onCancel}>
            Cancelar
          </Button>
          <Button disabled={!reason} onClick={submit}>
            Confirmar perda
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
