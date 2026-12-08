import {
  CRM_LOSS_REASON_WITH_RESUME_DATE,
  CRM_OPPORTUNITY_LOSS_REASON_LABELS,
  type CrmOpportunityLossReasonValue,
} from '@/src/lib/crm-opportunity-loss-reason'

/** Why a lead was lost: one of the opportunity reasons plus optional context. */
export interface CrmLeadLossInput {
  lossReason: CrmOpportunityLossReasonValue
  lossDetail?: string | null
  lossResumeAt?: Date | null
}

/** Loss columns of a lead that is not (or no longer) lost. */
export const CRM_LEAD_LOSS_CLEARED = {
  lossReason: null,
  lossDetail: null,
  lossResumeAt: null,
  lostReason: null,
  lostNote: null,
  retryAt: null,
} as const

/**
 * Loss columns for a lost lead. The legacy `lostReason` text carries the
 * reason label so the readers that predate the structured reason keep
 * working; the resume date only fits a postponement.
 */
export function crmLeadLossColumns(input: CrmLeadLossInput) {
  return {
    lossReason: input.lossReason,
    lossDetail: input.lossDetail?.trim() || null,
    lossResumeAt:
      input.lossReason === CRM_LOSS_REASON_WITH_RESUME_DATE
        ? (input.lossResumeAt ?? null)
        : null,
    lostReason: CRM_OPPORTUNITY_LOSS_REASON_LABELS[input.lossReason],
    lostNote: null,
    retryAt: null,
  }
}

/** What to show as the loss reason: the structured one, else the legacy text. */
export function crmLeadLossLabel(lead: {
  lossReason: CrmOpportunityLossReasonValue | null
  lostReason: string | null
}): string | null {
  return lead.lossReason
    ? CRM_OPPORTUNITY_LOSS_REASON_LABELS[lead.lossReason]
    : lead.lostReason
}
