import z from 'zod'
import type {
  ProductRelationValue,
  RecommendationSource,
  SuggestedKind,
} from '@/src/lib/crm-customer-recommendations'
import {
  CRM_RENEWAL_STATUSES,
  LOST_RENEWAL_STATUSES,
  type RenewalBucket,
  type RenewalStatus,
} from '@/src/lib/crm-customer-renewals'
import {
  CRM_OPPORTUNITY_KINDS,
  type CrmOpportunityKindValue,
} from '@/src/lib/crm-opportunity-kind'

/**
 * Customer growth: opportunities opened for existing customers, expansion
 * suggestions and the contract renewals board.
 */

const Id = z.string().trim().min(1).max(64)

export const RenewalStatusSchema = z.enum(CRM_RENEWAL_STATUSES)

// --- opportunities of a customer ---

export const CreateCrmCustomerOpportunitySchema = z.object({
  kind: z.enum(CRM_OPPORTUNITY_KINDS),
  name: z.string().trim().min(1).max(200).optional(),
  productId: Id.optional(),
  /** Contract a RENEWAL deal renews; defaults to the product's or the nearest due. */
  contractId: Id.optional(),
  /** Overrides the price-list price of the product line item. */
  unitPrice: z.number().min(0).optional(),
  amount: z.number().min(0).optional(),
  ownerId: Id.optional(),
  pipelineId: Id.optional(),
  stageId: Id.optional(),
  closeDate: z.coerce.date().optional(),
})
export type CreateCrmCustomerOpportunityDTO = z.infer<
  typeof CreateCrmCustomerOpportunitySchema
>

export interface CrmCustomerOpportunityDTO {
  id: string
  name: string
  kind: CrmOpportunityKindValue
  amount: number | null
  productId: string | null
  productName: string | null
  stageId: string
  stageName: string
  stageCategory: 'OPEN' | 'WON' | 'LOST'
  ownerId: string | null
  ownerName: string | null
  closeDate: string | null
  wonAt: string | null
  createdAt: string
}

export interface CrmCustomerOpportunitiesDTO {
  items: CrmCustomerOpportunityDTO[]
  totals: {
    count: number
    openValue: number
    wonValue: number
    lostValue: number
  }
}

// --- recommendations ---

export interface CrmRecommendationDTO {
  productId: string
  name: string
  relation: ProductRelationValue
  kind: SuggestedKind
  source: RecommendationSource
  basedOnProductId: string
  reason: string
  note: string | null
  unitPrice: number
  billingType: 'ONE_TIME' | 'MONTHLY' | 'YEARLY'
  priceSource: 'PRICE_LIST' | 'CATALOG'
}

// --- renewals ---

export const ListCrmRenewalsSchema = z.object({
  bucket: z.enum(['OVERDUE', 'D0_30', 'D31_60', 'D61_90', 'LATER']).optional(),
  status: RenewalStatusSchema.optional(),
  ownerId: Id.optional(),
  productId: Id.optional(),
  autoRenew: z.enum(['yes', 'no']).optional(),
  q: z.string().trim().max(120).optional(),
  /** Window (days back) of the renewed / churned KPIs. */
  periodDays: z.coerce.number().int().min(7).max(730).default(90),
})
export type ListCrmRenewalsQuery = z.infer<typeof ListCrmRenewalsSchema>

export const UpdateCrmRenewalStatusSchema = z
  .object({
    renewalStatus: RenewalStatusSchema,
    churnReason: z.string().trim().min(1).max(500).optional(),
  })
  .refine(
    (dto) =>
      !LOST_RENEWAL_STATUSES.includes(dto.renewalStatus) || !!dto.churnReason,
    { message: 'Informe o motivo do churn', path: ['churnReason'] },
  )
export type UpdateCrmRenewalStatusDTO = z.infer<
  typeof UpdateCrmRenewalStatusSchema
>

export interface CrmRenewalRowDTO {
  contractId: string
  customerId: string
  customerName: string
  contractName: string
  productId: string | null
  value: number
  billingType: 'ONE_TIME' | 'MONTHLY' | 'YEARLY'
  dueAt: string
  daysUntilDue: number
  bucket: RenewalBucket
  autoRenew: boolean
  contractStatus: 'ACTIVE' | 'EXPIRED' | 'CANCELED' | 'RENEWED'
  renewalStatus: RenewalStatus
  churnReason: string | null
  ownerId: string | null
  ownerName: string | null
  opportunityId: string | null
}

export interface CrmRenewalBoardDTO {
  rows: CrmRenewalRowDTO[]
  buckets: { bucket: RenewalBucket; count: number; value: number }[]
  kpis: {
    renewedCount: number
    lostCount: number
    renewalRate: number | null
    renewedValue: number
    churnedValue: number
    valueAtRisk: number
    periodDays: number
  }
}

export interface CrmRenewalScanResultDTO {
  workspaces: number
  opportunitiesCreated: number
  notified: number
  expired: number
  errors: number
}
