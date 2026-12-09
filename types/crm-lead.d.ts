import type { CrmLeadStageValue } from '@/src/lib/crm-funnel'
import type { CrmOpportunityLossReasonValue } from '@/src/lib/crm-opportunity-loss-reason'

export type CrmLeadStageDTO = CrmLeadStageValue

export type CrmLeadCloseResultDTO = 'WON' | 'LOST'

export type CrmLeadBillingTypeDTO = 'ONE_TIME' | 'MONTHLY' | 'YEARLY'

export type CrmLeadContactChannelDTO =
  | 'PHONE'
  | 'WHATSAPP'
  | 'EMAIL'
  | 'MEETING'
  | 'OTHER'

export type CrmLeadContactOutcomeDTO = 'ATTEMPTED' | 'REACHED'

export type CrmLeadMeetingFormatDTO = 'IN_PERSON' | 'ONLINE'

export type CrmLeadProposalFormatDTO = 'IN_PERSON' | 'ONLINE' | 'EMAIL' | 'OTHER'

export type CrmLeadInterestLevelDTO =
  | 'VERY_LOW'
  | 'LOW'
  | 'MEDIUM'
  | 'HIGH'
  | 'VERY_HIGH'

export type CrmLeadRuleFieldDTO =
  | 'name'
  | 'email'
  | 'phone'
  | 'company'
  | 'jobTitle'
  | 'source'
  | 'city'
  | 'newsletter_subscribed'
  | 'newsletter_opened'
  | 'newsletter_clicked'
  | 'lead_viewed'
  | 'lead_clicked'
  | 'lead_replied'
  | 'product_interest'
  | 'info_requested'
  | 'price_requested'
  | 'demo_requested'
  | 'proposal_requested'
  | 'no_interaction'
  | 'commercial_refusal'

export type CrmLeadTemperatureDTO = 'COLD' | 'WARM' | 'HOT' | 'QUALIFIED'

export type CrmLeadRuleOperatorDTO =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'is_empty'
  | 'is_not_empty'

export interface CrmLeadDTO {
  id: string
  workspaceId: string
  name: string
  emails: string[]
  phones: string[]
  company: string | null
  companyId: string | null
  jobTitle: string | null
  city: string | null
  state: string | null
  segment: string | null
  website: string | null
  /** Data de captação (automática, igual a `createdAt`). */
  capturedAt: string
  linkedin: string | null
  source: string | null
  channel: string | null
  /** Campanha de marketing de origem (texto livre). */
  campaign: string | null
  stage: CrmLeadStageDTO
  score: number
  temperature: CrmLeadTemperatureDTO
  temperatureManual: boolean
  scoreManual: boolean
  lastInteractionAt: string | null
  ownerId: string | null
  convertedPersonId: string | null
  closeResult: CrmLeadCloseResultDTO | null
  closedAt: string | null
  contractSignedAt: string | null
  billingType: CrmLeadBillingTypeDTO | null
  closedAmount: number | null
  lostReason: string | null
  lostNote: string | null
  retryAt: string | null
  lossReason: CrmOpportunityLossReasonValue | null
  lossDetail: string | null
  lossResumeAt: string | null
  createdById: string
  updatedById: string | null
  position: number
  createdAt: string
  updatedAt: string
}

export interface CrmLeadContactAttemptDTO {
  id: string
  leadId: string
  workspaceId: string
  contactedWith: string
  channel: CrmLeadContactChannelDTO
  outcome: CrmLeadContactOutcomeDTO
  occurredAt: string
  note: string | null
  createdById: string
  createdAt: string
}

export interface CrmLeadQualificationDTO {
  id: string
  leadId: string
  expectedCloseAt: string | null
  decisionMakerName: string
  decisionMakerRole: string
  qualifiedById: string
  createdAt: string
  updatedAt: string
}

export interface CrmLeadMeetingDTO {
  id: string
  leadId: string
  workspaceId: string
  scheduledAt: string
  format: CrmLeadMeetingFormatDTO
  contactPersonId: string | null
  contactPersonName: string | null
  interestDetails: string
  identifiedNeed: string
  createdById: string
  completedAt: string | null
  createdAt: string
}

export interface CrmLeadProposalPresentationDTO {
  id: string
  leadId: string
  /** Legacy proposal (presentations registered before ADR 0063). */
  proposalId: string | null
  /** Proposal document presented. */
  documentId: string | null
  presentedAt: string
  format: CrmLeadProposalFormatDTO
  amount: number
  interestLevel: CrmLeadInterestLevelDTO
  interactionsCount: number
  createdById: string
  createdAt: string
}

export interface CrmLeadScoringRuleDTO {
  id: string
  workspaceId: string
  field: CrmLeadRuleFieldDTO
  operator: CrmLeadRuleOperatorDTO
  value: string | null
  points: number
  active: boolean
  /** Newsletter opened/clicked rules: welcome series e-mails count too. */
  includeWelcome: boolean
  position: number
  createdAt: string
  updatedAt: string
}

export interface CrmLeadRoutingRuleDTO {
  id: string
  workspaceId: string
  field: CrmLeadRuleFieldDTO
  operator: CrmLeadRuleOperatorDTO
  value: string | null
  ownerId: string
  active: boolean
  position: number
  createdAt: string
  updatedAt: string
}

/** Reabertura de um lead perdido (com o snapshot da perda desfeita). */
export interface CrmLeadReopeningDTO {
  id: string
  leadId: string
  toStage: CrmLeadStageDTO
  reason: string
  previousLostReason: string | null
  previousLostNote: string | null
  previousClosedAt: string | null
  previousRetryAt: string | null
  reopenedById: string
  createdAt: string
}

export type CrmLeadStageEventModeDTO = 'MANUAL' | 'AUTOMATIC'

/** Uma mudança de etapa do lead (manual ou automática) e como desfazê-la. */
export interface CrmLeadStageEventDTO {
  id: string
  leadId: string
  fromStage: CrmLeadStageDTO
  toStage: CrmLeadStageDTO
  mode: CrmLeadStageEventModeDTO
  /** Evento de automação (`LeadAutomationEvent`); `null` nos movimentos manuais. */
  event: string | null
  /** Origem do movimento: `manual`, `contact-attempt`, `whatsapp`… */
  source: string
  refId: string | null
  actorId: string | null
  /** O que a mudança alterou: campos de fechamento, pessoa/oportunidade criadas. */
  previousSnapshot: Record<string, unknown> | null
  createdAt: string
  revertedAt: string | null
  revertedById: string | null
}
