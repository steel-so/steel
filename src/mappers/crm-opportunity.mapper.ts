import type {
  CrmOpportunity,
  CrmOpportunityLineItem,
  CrmOpportunityReopening,
} from '@prisma/client'
import type {
  CrmOpportunityDTO,
  CrmOpportunityLineItemDTO,
  CrmOpportunityReopeningDTO,
} from '@/types/crm-opportunity'

export function toCrmOpportunityDTO(
  opportunity: CrmOpportunity & {
    lineItems?: Pick<CrmOpportunityLineItem, 'id' | 'productId' | 'name'>[]
  },
): CrmOpportunityDTO {
  return {
    id: opportunity.id,
    name: opportunity.name,
    amount: opportunity.amount ? Number(opportunity.amount) : null,
    probability: opportunity.probability ?? null,
    closeDate: opportunity.closeDate
      ? opportunity.closeDate.toISOString()
      : null,
    pipelineId: opportunity.pipelineId,
    stageId: opportunity.stageId,
    companyId: opportunity.companyId,
    leadId: opportunity.leadId,
    productId: opportunity.productId,
    pointOfContactId: opportunity.pointOfContactId,
    ownerId: opportunity.ownerId,
    ownerStrategy: opportunity.ownerStrategy,
    source: opportunity.source,
    workspaceId: opportunity.workspaceId,
    createdById: opportunity.createdById,
    updatedById: opportunity.updatedById,
    position: opportunity.position,
    createdAt: opportunity.createdAt.toISOString(),
    updatedAt: opportunity.updatedAt.toISOString(),
    wonAt: opportunity.wonAt ? opportunity.wonAt.toISOString() : null,
    stageChangedAt: opportunity.stageChangedAt
      ? opportunity.stageChangedAt.toISOString()
      : null,
    lossReason: opportunity.lossReason,
    lossDetail: opportunity.lossDetail,
    lossResumeAt: opportunity.lossResumeAt
      ? opportunity.lossResumeAt.toISOString()
      : null,
    kind: opportunity.kind,
    customerId: opportunity.customerId,
    renewalContractId: opportunity.renewalContractId,
    ...(opportunity.lineItems
      ? {
          lineItems: opportunity.lineItems.map(({ id, productId, name }) => ({
            id,
            productId,
            name,
          })),
        }
      : {}),
  }
}

export function toCrmOpportunityLineItemDTO(
  item: CrmOpportunityLineItem,
): CrmOpportunityLineItemDTO {
  return {
    id: item.id,
    opportunityId: item.opportunityId,
    productId: item.productId,
    name: item.name,
    quantity: item.quantity,
    unitPrice: Number(item.unitPrice),
    discountPct: Number(item.discountPct),
    billingType: item.billingType,
    total: Number(item.total),
    position: item.position,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  }
}

export function toCrmOpportunityReopeningDTO(
  reopening: CrmOpportunityReopening,
): CrmOpportunityReopeningDTO {
  return {
    id: reopening.id,
    opportunityId: reopening.opportunityId,
    reason: reopening.reason,
    previousStageId: reopening.previousStageId,
    toStageId: reopening.toStageId,
    previousLossReason: reopening.previousLossReason,
    previousLossDetail: reopening.previousLossDetail,
    reopenedById: reopening.reopenedById,
    createdAt: reopening.createdAt.toISOString(),
  }
}
