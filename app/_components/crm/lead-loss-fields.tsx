'use client'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  CRM_LOSS_REASON_WITH_RESUME_DATE,
  CRM_OPPORTUNITY_LOSS_REASON_OPTIONS,
  type CrmOpportunityLossReasonValue,
} from '@/src/lib/crm-opportunity-loss-reason'

/** What the user typed about why a lead was lost. */
export interface LeadLossDraft {
  reason: CrmOpportunityLossReasonValue | ''
  detail: string
  resumeAt: string
}

export const EMPTY_LEAD_LOSS_DRAFT: LeadLossDraft = {
  reason: '',
  detail: '',
  resumeAt: '',
}

/** The body fields of the close-lost and stage-move calls; `null` until a reason is chosen. */
export function leadLossPayload(draft: LeadLossDraft): {
  lossReason: CrmOpportunityLossReasonValue
  lossDetail?: string
  lossResumeAt?: string
} | null {
  if (!draft.reason) return null
  return {
    lossReason: draft.reason,
    ...(draft.detail.trim() ? { lossDetail: draft.detail.trim() } : {}),
    ...(draft.reason === CRM_LOSS_REASON_WITH_RESUME_DATE && draft.resumeAt
      ? { lossResumeAt: draft.resumeAt }
      : {}),
  }
}

/** Reason select (the eight opportunity reasons), resume date and details. */
export function LeadLossFields({
  idPrefix = 'lead-loss',
  value,
  onChange,
}: {
  idPrefix?: string
  value: LeadLossDraft
  onChange: (next: LeadLossDraft) => void
}) {
  return (
    <div className='grid gap-3'>
      <div className='grid gap-1.5'>
        <Label htmlFor={`${idPrefix}-reason`}>Motivo da perda</Label>
        <select
          id={`${idPrefix}-reason`}
          value={value.reason}
          onChange={(event) =>
            onChange({
              ...value,
              reason: event.target.value as LeadLossDraft['reason'],
            })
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
      {value.reason === CRM_LOSS_REASON_WITH_RESUME_DATE ? (
        <div className='grid gap-1.5'>
          <Label htmlFor={`${idPrefix}-resume`}>
            Data de retomada (opcional)
          </Label>
          <Input
            id={`${idPrefix}-resume`}
            type='date'
            value={value.resumeAt}
            onChange={(event) =>
              onChange({ ...value, resumeAt: event.target.value })
            }
          />
        </div>
      ) : null}
      <div className='grid gap-1.5'>
        <Label htmlFor={`${idPrefix}-detail`}>Detalhes (opcional)</Label>
        <Textarea
          id={`${idPrefix}-detail`}
          value={value.detail}
          maxLength={1000}
          rows={2}
          onChange={(event) =>
            onChange({ ...value, detail: event.target.value })
          }
        />
      </div>
    </div>
  )
}
