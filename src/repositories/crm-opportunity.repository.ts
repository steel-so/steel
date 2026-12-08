import type {
  CrmBillingType,
  CrmOpportunity,
  CrmOpportunityKind,
  CrmOpportunityLineItem,
  CrmOpportunityLossReason,
  CrmOpportunityReopening,
  CrmOwnerStrategy,
  Prisma,
} from '@prisma/client'
import { notFound } from '@/src/errors'
import { computeLineItemTotal } from '@/src/lib/crm-line-item-total'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

type OpportunityWithLineItems = Prisma.CrmOpportunityGetPayload<{
  include: {
    lineItems: { select: { id: true; productId: true; name: true } }
  }
}>

export const CrmOpportunityRepository = {
  async listByWorkspace(
    workspaceId: string,
    filters?: {
      pipelineId?: string
      stageId?: string
      productId?: string
      leadId?: string
      lossReason?: CrmOpportunityLossReason
    },
  ): Promise<Result<OpportunityWithLineItems[]>> {
    try {
      const opportunities = await prisma.crmOpportunity.findMany({
        include: {
          lineItems: {
            select: { id: true, productId: true, name: true },
            orderBy: { position: 'asc' },
          },
        },
        where: {
          workspaceId,
          deletedAt: null,
          ...(filters?.pipelineId ? { pipelineId: filters.pipelineId } : {}),
          ...(filters?.stageId ? { stageId: filters.stageId } : {}),
          ...(filters?.productId ? { productId: filters.productId } : {}),
          ...(filters?.leadId ? { leadId: filters.leadId } : {}),
          ...(filters?.lossReason ? { lossReason: filters.lossReason } : {}),
        },
        orderBy: { position: 'asc' },
      })
      return ok(opportunities)
    } catch (error) {
      return err(dbError('Failed to list CRM opportunities', error))
    }
  },

  /** Natural-language search (C10): a prebuilt `where`/`orderBy`, capped. */
  async search(
    where: Prisma.CrmOpportunityWhereInput,
    orderBy: Prisma.CrmOpportunityOrderByWithRelationInput[],
    take: number,
  ): Promise<Result<CrmOpportunity[]>> {
    try {
      const opportunities = await prisma.crmOpportunity.findMany({
        where,
        orderBy,
        take,
      })
      return ok(opportunities)
    } catch (error) {
      return err(dbError('Failed to search CRM opportunities', error))
    }
  },

  /** Oportunidades vivas com etapa incluída, para o forecast. */
  async listOpenAndWonWithStage(
    workspaceId: string,
  ): Promise<
    Result<
      (CrmOpportunity & { stage: { probability: number; category: string } })[]
    >
  > {
    try {
      const opportunities = await prisma.crmOpportunity.findMany({
        where: { workspaceId, deletedAt: null, closeDate: { not: null } },
        include: { stage: { select: { probability: true, category: true } } },
      })
      return ok(opportunities)
    } catch (error) {
      return err(dbError('Failed to list CRM opportunities with stage', error))
    }
  },

  async findById(
    id: string,
    workspaceId: string,
  ): Promise<Result<CrmOpportunity>> {
    try {
      const opportunity = await prisma.crmOpportunity.findFirst({
        where: { id, workspaceId, deletedAt: null },
      })
      if (!opportunity) return err(notFound('CrmOpportunity'))
      return ok(opportunity)
    } catch (error) {
      return err(dbError('Failed to find CRM opportunity by id', error))
    }
  },

  /** Live opportunity already tied to the lead, if any. */
  async findFirstByLead(
    leadId: string,
    workspaceId: string,
  ): Promise<Result<CrmOpportunity | null>> {
    try {
      const found = await prisma.crmOpportunity.findFirst({
        where: { leadId, workspaceId, deletedAt: null },
        orderBy: { createdAt: 'asc' },
      })
      return ok(found)
    } catch (error) {
      return err(dbError('Failed to find CRM opportunity by lead', error))
    }
  },

  async create(data: {
    workspaceId: string
    createdById: string
    name: string
    amount?: number
    probability?: number
    closeDate?: Date
    pipelineId: string
    stageId: string
    companyId?: string
    leadId?: string
    productId?: string
    pointOfContactId?: string
    ownerId?: string
    ownerStrategy?: CrmOwnerStrategy
    source?: string
    leadId?: string
    wonAt?: Date
    lossReason?: CrmOpportunityLossReason
    lossDetail?: string | null
    lossResumeAt?: Date | null
    kind?: CrmOpportunityKind
    customerId?: string
    renewalContractId?: string
    renewalTermEnd?: Date
  }): Promise<Result<CrmOpportunity>> {
    try {
      const position = await prisma.crmOpportunity.count({
        where: { stageId: data.stageId, deletedAt: null },
      })
      const opportunity = await prisma.crmOpportunity.create({
        data: { ...data, position },
      })
      return ok(opportunity)
    } catch (error) {
      return err(dbError('Failed to create CRM opportunity', error))
    }
  },

  async update(
    id: string,
    data: {
      name?: string
      amount?: number | null
      probability?: number | null
      closeDate?: Date | null
      pipelineId?: string
      stageId?: string
      companyId?: string | null
      leadId?: string | null
      productId?: string | null
      pointOfContactId?: string | null
      ownerId?: string | null
      ownerStrategy?: CrmOwnerStrategy | null
      source?: string | null
      updatedById?: string
      wonAt?: Date | null
      lossReason?: CrmOpportunityLossReason | null
      lossDetail?: string | null
      lossResumeAt?: Date | null
      stageChangedAt?: Date
      contactChangedAt?: Date
    },
  ): Promise<Result<CrmOpportunity>> {
    try {
      const opportunity = await prisma.crmOpportunity.update({
        where: { id },
        data,
      })
      return ok(opportunity)
    } catch (error) {
      return err(dbError('Failed to update CRM opportunity', error))
    }
  },

  /**
   * An OPEN-stage opportunity of the same lead and product (the one-per-
   * product guard), ignoring `excludeId` (the record being edited).
   */
  async findOpenByLeadAndProduct(
    workspaceId: string,
    leadId: string,
    productId: string,
    excludeId?: string,
  ): Promise<Result<CrmOpportunity | null>> {
    try {
      const opportunity = await prisma.crmOpportunity.findFirst({
        where: {
          workspaceId,
          leadId,
          productId,
          deletedAt: null,
          stage: { category: 'OPEN' },
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
      })
      return ok(opportunity)
    } catch (error) {
      return err(
        dbError('Failed to look up open opportunity by product', error),
      )
    }
  },

  /**
   * Moves a LOST opportunity back to an open stage and writes the history row
   * in one transaction, clearing the loss data. Returns `null` when the
   * opportunity is no longer in the expected state.
   */
  async reopen(
    id: string,
    data: {
      workspaceId: string
      reason: string
      fromStageId: string
      toStageId: string
      pipelineId: string
      reopenedById: string
    },
  ): Promise<Result<CrmOpportunity | null>> {
    try {
      const opportunity = await prisma.$transaction(async (tx) => {
        const current = await tx.crmOpportunity.findFirst({
          where: {
            id,
            workspaceId: data.workspaceId,
            stageId: data.fromStageId,
            deletedAt: null,
          },
        })
        if (!current) return null
        await tx.crmOpportunityReopening.create({
          data: {
            opportunityId: id,
            workspaceId: data.workspaceId,
            reason: data.reason,
            previousStageId: data.fromStageId,
            toStageId: data.toStageId,
            previousLossReason: current.lossReason,
            previousLossDetail: current.lossDetail,
            reopenedById: data.reopenedById,
          },
        })
        const position = await tx.crmOpportunity.count({
          where: { stageId: data.toStageId, deletedAt: null },
        })
        return tx.crmOpportunity.update({
          where: { id },
          data: {
            pipelineId: data.pipelineId,
            stageId: data.toStageId,
            position,
            lossReason: null,
            lossDetail: null,
            lossResumeAt: null,
            wonAt: null,
            stageChangedAt: new Date(),
            updatedById: data.reopenedById,
          },
        })
      })
      return ok(opportunity)
    } catch (error) {
      return err(dbError('Failed to reopen CRM opportunity', error))
    }
  },

  async listReopenings(
    opportunityId: string,
  ): Promise<Result<CrmOpportunityReopening[]>> {
    try {
      const reopenings = await prisma.crmOpportunityReopening.findMany({
        where: { opportunityId },
        orderBy: { createdAt: 'desc' },
      })
      return ok(reopenings)
    } catch (error) {
      return err(dbError('Failed to list CRM opportunity reopenings', error))
    }
  },

  async softDelete(id: string): Promise<Result<void>> {
    try {
      await prisma.crmOpportunity.update({
        where: { id },
        data: { deletedAt: new Date() },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to delete CRM opportunity', error))
    }
  },

  async reorderInStage(
    stageId: string,
    orderedIds: string[],
  ): Promise<Result<void>> {
    try {
      await prisma.$transaction(
        orderedIds.map((id, position) =>
          prisma.crmOpportunity.update({
            where: { id, stageId },
            data: { position },
          }),
        ),
      )
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to reorder CRM opportunities', error))
    }
  },

  /** Reordena globalmente (independente da etapa) — usado pela grade genérica. */
  async reorder(
    workspaceId: string,
    orderedIds: string[],
  ): Promise<Result<void>> {
    try {
      await prisma.$transaction(
        orderedIds.map((id, position) =>
          prisma.crmOpportunity.update({
            where: { id, workspaceId },
            data: { position },
          }),
        ),
      )
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to reorder CRM opportunities', error))
    }
  },
}

export const CrmOpportunityLineItemRepository = {
  async listByOpportunity(
    opportunityId: string,
  ): Promise<Result<CrmOpportunityLineItem[]>> {
    try {
      const items = await prisma.crmOpportunityLineItem.findMany({
        where: { opportunityId },
        orderBy: { position: 'asc' },
      })
      return ok(items)
    } catch (error) {
      return err(dbError('Failed to list CRM opportunity line items', error))
    }
  },

  async findById(
    id: string,
    opportunityId: string,
  ): Promise<Result<CrmOpportunityLineItem>> {
    try {
      const item = await prisma.crmOpportunityLineItem.findFirst({
        where: { id, opportunityId },
      })
      if (!item) return err(notFound('CrmOpportunityLineItem'))
      return ok(item)
    } catch (error) {
      return err(
        dbError('Failed to find CRM opportunity line item by id', error),
      )
    }
  },

  async create(data: {
    opportunityId: string
    productId?: string
    name: string
    quantity: number
    unitPrice: number
    discountPct: number
    billingType: CrmBillingType
  }): Promise<Result<CrmOpportunityLineItem>> {
    try {
      const position = await prisma.crmOpportunityLineItem.count({
        where: { opportunityId: data.opportunityId },
      })
      const item = await prisma.crmOpportunityLineItem.create({
        data: {
          ...data,
          total: computeLineItemTotal(
            data.quantity,
            data.unitPrice,
            data.discountPct,
          ),
          position,
        },
      })
      return ok(item)
    } catch (error) {
      return err(dbError('Failed to create CRM opportunity line item', error))
    }
  },

  async update(
    id: string,
    data: {
      name?: string
      quantity?: number
      unitPrice?: number
      discountPct?: number
      billingType?: CrmBillingType
      productId?: string | null
    },
  ): Promise<Result<CrmOpportunityLineItem>> {
    try {
      const existing = await prisma.crmOpportunityLineItem.findUnique({
        where: { id },
      })
      if (!existing) return err(notFound('CrmOpportunityLineItem'))

      const quantity = data.quantity ?? existing.quantity
      const unitPrice = data.unitPrice ?? Number(existing.unitPrice)
      const discountPct = data.discountPct ?? Number(existing.discountPct)

      const item = await prisma.crmOpportunityLineItem.update({
        where: { id },
        data: {
          ...data,
          total: computeLineItemTotal(quantity, unitPrice, discountPct),
        },
      })
      return ok(item)
    } catch (error) {
      return err(dbError('Failed to update CRM opportunity line item', error))
    }
  },

  async delete(id: string): Promise<Result<void>> {
    try {
      await prisma.crmOpportunityLineItem.delete({ where: { id } })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to delete CRM opportunity line item', error))
    }
  },
}
