import type { CrmCampaignCustomerFilters } from '@/src/schemas/crm-customer-campaign.schema'

export type CrmCampaignCustomerFiltersDTO = CrmCampaignCustomerFilters

export interface CrmCustomerCampaignPresetDTO {
  id: 'winback-inactive' | 'winback-expired-contract' | 'at-risk'
  name: string
  description: string
  filters: CrmCampaignCustomerFiltersDTO
  emailSubject: string
  whatsappDelayHours: number
  maxAttemptsPerLead: number
}

export interface CrmCustomerCampaignCreatedDTO {
  id: string
  name: string
  slug: string
  /** Whether the WhatsApp message was switched on (a Z-API connection exists). */
  whatsappEnabled: boolean
}

export type CrmCustomerRecoveryReasonDTO = 'REACTIVATED' | 'WON_DEAL'

export interface CrmCampaignRecoveredCustomerDTO {
  customerId: string
  name: string
  reasons: CrmCustomerRecoveryReasonDTO[]
  recoveredAt: string
}

export interface CrmCampaignRecoveryDTO {
  /** Customers inside the campaign (audience snapshot + win-back enrollments). */
  enrolled: number
  /** Of those, how many were INACTIVE when they entered. */
  wereInactive: number
  recovered: number
  reactivated: number
  wonDeal: number
  /** recovered / enrolled (0 to 1); null without customers. */
  rate: number | null
  customers: CrmCampaignRecoveredCustomerDTO[]
}
