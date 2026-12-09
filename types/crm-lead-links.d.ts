export interface CrmLeadLinkRefDTO {
  id: string
  name: string
}

export interface CrmLeadLinkOpportunityDTO extends CrmLeadLinkRefDTO {
  amount: number | null
  stageName: string
  pipelineName: string
  stageCategory: 'OPEN' | 'WON' | 'LOST'
  productId: string | null
  productName: string | null
  lossReason: string | null
  /** Expected close date (ISO), when set. */
  closeDate: string | null
  /** Effective probability: the deal override, else the stage default. */
  probability: number
  /** amount x probability / 100. */
  weightedAmount: number
}

export interface CrmLeadLinkProposalDTO extends CrmLeadLinkRefDTO {
  status: 'DRAFT' | 'SENT' | 'VIEWED' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED'
}

/** One channel of a campaign sent to the lead and how far it got. */
export interface CrmLeadCampaignDeliveryDTO {
  channel: 'EMAIL' | 'WHATSAPP'
  /** Most advanced step, in pt-BR: Enviado, Entregue, Lido, Respondeu... */
  status: string
  at: string | null
}

export interface CrmLeadLinkCampaignDTO extends CrmLeadLinkRefDTO {
  emailStatus: string
  whatsappStatus: string
  deliveries: CrmLeadCampaignDeliveryDTO[]
  sentAt: string
  converted: boolean
}

export interface CrmLeadLinkNoteDTO {
  id: string
  title: string | null
  /** First line of the body, for notes saved without a title. */
  preview: string | null
  createdAt: string
}

/** Everything a lead owns or is connected to, for the lead side panel. */
export interface CrmLeadLinksDTO {
  company: CrmLeadLinkRefDTO | null
  person: CrmLeadLinkRefDTO | null
  opportunities: CrmLeadLinkOpportunityDTO[]
  proposals: CrmLeadLinkProposalDTO[]
  campaigns: CrmLeadLinkCampaignDTO[]
  interestProducts: CrmLeadLinkRefDTO[]
  notes: { total: number; latest: CrmLeadLinkNoteDTO[] }
  score: { total: number; events: number }
  origin: {
    formName: string | null
    adHeadline: string | null
    adSourceType: string | null
  }
}

export interface CrmLeadLinkOptionDTO {
  id: string
  label: string
  hint: string | null
}
