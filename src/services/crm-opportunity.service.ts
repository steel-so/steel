import type { CrmBillingType, CrmOpportunityLossReason } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import {
  badRequest,
  crmOpportunityDuplicateProduct,
  crmOpportunityLossReasonRequired,
  crmOpportunityReopenNotAllowed,
  crmPipelineNotFound,
} from '@/src/errors'
import { computeLineItemTotal } from '@/src/lib/crm-line-item-total'
import { skipsLeadProductGuard } from '@/src/lib/crm-opportunity-kind'
import { CRM_LOSS_REASON_WITH_RESUME_DATE } from '@/src/lib/crm-opportunity-loss-reason'
import type { QueryWindow } from '@/src/lib/page-window'
import { err, ok, type Result } from '@/src/lib/result'
import { indexSearchDocument } from '@/src/lib/search/index-hooks'
import {
  toCrmOpportunityDTO,
  toCrmOpportunityLineItemDTO,
  toCrmOpportunityReopeningDTO,
} from '@/src/mappers/crm-opportunity.mapper'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import {
  CrmOpportunityLineItemRepository,
  CrmOpportunityRepository,
} from '@/src/repositories/crm-opportunity.repository'
import {
  CrmPipelineRepository,
  CrmPipelineStageRepository,
} from '@/src/repositories/crm-pipeline.repository'
import { CrmProductRepository } from '@/src/repositories/crm-product.repository'
import type {
  CreateCrmOpportunityDTO,
  CreateCrmOpportunityLineItemDTO,
  ReopenCrmOpportunityDTO,
  UpdateCrmOpportunityDTO,
  UpdateCrmOpportunityLineItemDTO,
} from '@/src/schemas/crm-opportunity.schema'
import type {
  CrmOpportunityDTO,
  CrmOpportunityLineItemDTO,
  CrmOpportunityReopeningDTO,
} from '@/types/crm-opportunity'
import { assertModuleMember } from './authz'
import { recordCrmActivity } from './crm-activity-recorder'
import {
  applyCustomFieldValues,
  withCustomFields,
  withCustomFieldsList,
} from './crm-custom-field-sync'
import { CrmCustomerGrowthHooks } from './crm-customer-growth-hooks.service'
import { CrmLeadFunnelTrigger } from './crm-lead-funnel-trigger'
import { assertLinkedRecords } from './crm-linked-records'
import {
  notifyCrmOpportunityAssigned,
  notifyCrmOpportunityReopened,
} from './crm-notifications'
import { CrmOpportunityOwnerService } from './crm-opportunity-owner.service'
import { emitCrmOpportunityStageWebhooks } from './crm-opportunity-webhooks'
import { CrmPipelineService } from './crm-pipeline.service'
import { dispatchCrmWorkflowRecordEvent } from './crm-workflow-dispatcher'

/** `won`: the stage is of category WON (stamps `wonAt`, ADR 0031). */
type StageRefs = {
  pipelineId: string
  stageId: string
  won?: boolean
  lost?: boolean
}

/** Loss columns written together; `undefined` leaves the column alone. */
type LossColumns = {
  lossReason?: CrmOpportunityLossReason | null
  lossDetail?: string | null
  lossResumeAt?: Date | null
}

type LossInput = {
  lossReason?: CrmOpportunityLossReason
  lossDetail?: string | null
  lossResumeAt?: Date | null
}

const NO_LOSS: LossColumns = {
  lossReason: null,
  lossDetail: null,
  lossResumeAt: null,
}

/** Loss columns for a validated reason; the resume date only fits a postponement. */
function lossColumnsFrom(
  reason: CrmOpportunityLossReason,
  input: LossInput,
): LossColumns {
  return {
    lossReason: reason,
    lossDetail: input.lossDetail?.trim() || null,
    lossResumeAt:
      reason === CRM_LOSS_REASON_WITH_RESUME_DATE
        ? (input.lossResumeAt ?? null)
        : null,
  }
}

/** Creating straight into a LOST stage needs a reason, like moving there. */
function lossForCreate(refs: StageRefs, input: LossInput): Result<LossColumns> {
  if (!refs.lost) return ok({})
  if (!input.lossReason) return err(crmOpportunityLossReasonRequired())
  return ok(lossColumnsFrom(input.lossReason, input))
}

/**
 * Loss columns for an update. Entering a LOST stage requires the reason;
 * leaving one clears it; editing the reason while parked in LOST is allowed.
 */
function lossForUpdate(
  refs: StageRefs | null,
  stageChanged: boolean,
  currentlyLost: boolean,
  input: LossInput,
): Result<LossColumns> {
  const willBeLost = refs ? Boolean(refs.lost) : currentlyLost
  if (!willBeLost) {
    if (input.lossReason) {
      return err(badRequest('O motivo de perda só vale para etapas de perda'))
    }
    return ok(stageChanged && currentlyLost ? NO_LOSS : {})
  }
  if (input.lossReason) return ok(lossColumnsFrom(input.lossReason, input))
  if (stageChanged && !currentlyLost) {
    return err(crmOpportunityLossReasonRequired())
  }
  return ok({})
}

/** Validates the lead and the primary product and applies the one-open-per-product guard. */
async function resolveLeadAndProduct(
  workspaceId: string,
  input: {
    leadId?: string | null
    productId?: string | null
    open: boolean
    allowDuplicateProduct?: boolean
    excludeId?: string
    /** `false` when the product was already loaded from the catalog. */
    validateProduct?: boolean
  },
): Promise<Result<void>> {
  if (input.leadId) {
    const lead = await CrmLeadRepository.findById(input.leadId, workspaceId)
    if (!lead.ok) return lead
  }
  if (input.productId && input.validateProduct !== false) {
    const product = await CrmProductRepository.findById(
      input.productId,
      workspaceId,
    )
    if (!product.ok) return product
  }
  if (
    input.leadId &&
    input.productId &&
    input.open &&
    !input.allowDuplicateProduct
  ) {
    const duplicate = await CrmOpportunityRepository.findOpenByLeadAndProduct(
      workspaceId,
      input.leadId,
      input.productId,
      input.excludeId,
    )
    if (!duplicate.ok) return duplicate
    if (duplicate.value) return err(crmOpportunityDuplicateProduct())
  }
  return ok(undefined)
}

/** Primeira etapa (categoria OPEN, ou a primeira por posição) do pipeline. */
async function firstStageOf(
  workspaceId: string,
  pipelineId: string,
): Promise<Result<{ id: string; won: boolean; lost: boolean }>> {
  const pipeline = await CrmPipelineRepository.findById(pipelineId, workspaceId)
  if (!pipeline.ok) return pipeline

  const stages = await CrmPipelineStageRepository.listByPipeline(pipelineId)
  if (!stages.ok) return stages
  if (stages.value.length === 0) return err(crmPipelineNotFound())

  const ordered = [...stages.value].sort((a, b) => a.position - b.position)
  const stage = ordered.find((s) => s.category === 'OPEN') ?? ordered[0]
  return ok({
    id: stage.id,
    won: stage.category === 'WON',
    lost: stage.category === 'LOST',
  })
}

/** First OPEN stage of the pipeline (the reopen default). */
async function firstOpenStageOf(
  workspaceId: string,
  pipelineId: string,
): Promise<Result<{ id: string }>> {
  const pipeline = await CrmPipelineRepository.findById(pipelineId, workspaceId)
  if (!pipeline.ok) return pipeline
  const stages = await CrmPipelineStageRepository.listByPipeline(pipelineId)
  if (!stages.ok) return stages
  const open = [...stages.value]
    .sort((a, b) => a.position - b.position)
    .find((stage) => stage.category === 'OPEN')
  if (!open) return err(badRequest('O funil não tem uma etapa aberta'))
  return ok({ id: open.id })
}

/**
 * Valida que `stageId` pertence ao `pipelineId` informado e à workspace;
 * devolve se a etapa é de ganho.
 */
async function assertStage(
  workspaceId: string,
  pipelineId: string,
  stageId: string,
): Promise<Result<{ won: boolean; lost: boolean }>> {
  const pipeline = await CrmPipelineRepository.findById(pipelineId, workspaceId)
  if (!pipeline.ok) return pipeline

  const stage = await CrmPipelineStageRepository.findById(stageId, pipelineId)
  if (!stage.ok) return stage

  return ok({
    won: stage.value.category === 'WON',
    lost: stage.value.category === 'LOST',
  })
}

/** Resolve pipeline+etapa para a criação, aplicando os defaults da workspace. */
async function resolveStageForCreate(
  workspaceId: string,
  input: { pipelineId?: string; stageId?: string },
): Promise<Result<StageRefs>> {
  if (input.stageId) {
    if (!input.pipelineId) {
      return err(badRequest('Informe o pipeline ao definir a etapa'))
    }
    const valid = await assertStage(
      workspaceId,
      input.pipelineId,
      input.stageId,
    )
    if (!valid.ok) return valid
    return ok({
      pipelineId: input.pipelineId,
      stageId: input.stageId,
      won: valid.value.won,
      lost: valid.value.lost,
    })
  }
  if (input.pipelineId) {
    const stage = await firstStageOf(workspaceId, input.pipelineId)
    if (!stage.ok) return stage
    return ok({
      pipelineId: input.pipelineId,
      stageId: stage.value.id,
      won: stage.value.won,
      lost: stage.value.lost,
    })
  }
  return CrmPipelineService.resolveDefaultStage(workspaceId)
}

/**
 * Resolve pipeline+etapa para a atualização. Retorna `null` quando nem
 * pipelineId nem stageId foram informados (nada a mudar). Quando só
 * pipelineId muda, a etapa é resolvida para a primeira do pipeline alvo.
 */
async function resolveStageForUpdate(
  workspaceId: string,
  currentPipelineId: string,
  input: { pipelineId?: string; stageId?: string },
): Promise<Result<StageRefs | null>> {
  if (input.pipelineId === undefined && input.stageId === undefined) {
    return ok(null)
  }
  const targetPipelineId = input.pipelineId ?? currentPipelineId
  if (input.stageId !== undefined) {
    const valid = await assertStage(
      workspaceId,
      targetPipelineId,
      input.stageId,
    )
    if (!valid.ok) return valid
    return ok({
      pipelineId: targetPipelineId,
      stageId: input.stageId,
      won: valid.value.won,
      lost: valid.value.lost,
    })
  }
  const stage = await firstStageOf(workspaceId, targetPipelineId)
  if (!stage.ok) return stage
  return ok({
    pipelineId: targetPipelineId,
    stageId: stage.value.id,
    won: stage.value.won,
    lost: stage.value.lost,
  })
}

/**
 * `wonAt` after a stage change: stamped when the deal enters a WON stage
 * (kept when it was already won), cleared when it leaves one. `undefined`
 * leaves the column alone.
 */
function nextWonAt(
  refs: StageRefs | null,
  current: Date | null,
): Date | null | undefined {
  if (!refs) return undefined
  if (refs.won) return current ?? new Date()
  return current === null ? undefined : null
}

export const CrmOpportunityService = {
  async list(
    actorId: string,
    workspaceId: string,
    filters: {
      pipelineId?: string
      stageId?: string
      productId?: string
      leadId?: string
      lossReason?: CrmOpportunityLossReason
      page?: QueryWindow
    },
  ): Promise<Result<CrmOpportunityDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const result = await CrmOpportunityRepository.listByWorkspace(
      workspaceId,
      filters,
    )
    if (!result.ok) return result

    return withCustomFieldsList(result.value.map(toCrmOpportunityDTO))
  },

  async getById(
    actorId: string,
    workspaceId: string,
    opportunityId: string,
  ): Promise<Result<CrmOpportunityDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const result = await CrmOpportunityRepository.findById(
      opportunityId,
      workspaceId,
    )
    if (!result.ok) return result

    return withCustomFields(toCrmOpportunityDTO(result.value))
  },

  async create(
    actorId: string,
    workspaceId: string,
    dto: CreateCrmOpportunityDTO,
  ): Promise<Result<CrmOpportunityDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'CREATE',
    })
    if (!membership.ok) return membership

    const stageRefs = await resolveStageForCreate(workspaceId, {
      pipelineId: dto.pipelineId,
      stageId: dto.stageId,
    })
    if (!stageRefs.ok) return stageRefs

    // Resolve the catalog items first so an unknown product aborts before the
    // opportunity exists (no half-created records).
    const linkedItems: Array<{
      productId: string
      name: string
      quantity: number
      unitPrice: number
      discountPct: number
      billingType: CrmBillingType
    }> = []
    for (const input of dto.lineItems ?? []) {
      const product = await CrmProductRepository.findById(
        input.productId,
        workspaceId,
      )
      if (!product.ok) return product
      linkedItems.push({
        productId: product.value.id,
        name: product.value.name,
        quantity: input.quantity,
        unitPrice: input.unitPrice ?? Number(product.value.unitPrice),
        discountPct: input.discountPct,
        billingType: product.value.billingType,
      })
    }
    const productId = dto.productId ?? linkedItems[0]?.productId
    const links = await assertLinkedRecords(workspaceId, {
      companyId: dto.companyId,
      personId: dto.pointOfContactId,
      memberId: dto.ownerId,
    })
    if (!links.ok) return links
    const loss = lossForCreate(stageRefs.value, dto)
    if (!loss.ok) return loss
    const customerLink = await CrmCustomerGrowthHooks.validateLink(
      workspaceId,
      dto,
    )
    if (!customerLink.ok) return customerLink
    const linkage = await resolveLeadAndProduct(workspaceId, {
      leadId: dto.leadId,
      productId,
      validateProduct: dto.productId !== undefined,
      open: !stageRefs.value.won && !stageRefs.value.lost,
      allowDuplicateProduct:
        dto.allowDuplicateProduct || skipsLeadProductGuard(dto.kind),
    })
    if (!linkage.ok) return linkage

    const itemsTotal = linkedItems.reduce(
      (sum, item) =>
        sum +
        Number(
          computeLineItemTotal(item.quantity, item.unitPrice, item.discountPct),
        ),
      0,
    )

    const routed = await CrmOpportunityOwnerService.routeForCreate({
      workspaceId,
      ownerId: dto.ownerId,
      companyId: dto.companyId,
      pointOfContactId: dto.pointOfContactId,
      productIds: linkedItems.map((item) => item.productId),
    })

    const result = await CrmOpportunityRepository.create({
      workspaceId,
      createdById: actorId,
      name: dto.name,
      amount:
        dto.amount ??
        (linkedItems.length > 0
          ? Math.round(itemsTotal * 100) / 100
          : undefined),
      probability: dto.probability,
      closeDate: dto.closeDate,
      pipelineId: stageRefs.value.pipelineId,
      stageId: stageRefs.value.stageId,
      companyId: dto.companyId,
      leadId: dto.leadId,
      productId,
      pointOfContactId: dto.pointOfContactId,
      ownerId: dto.ownerId ?? routed?.ownerId,
      ownerStrategy: routed?.strategy,
      source: dto.source,
      kind: dto.kind,
      customerId: dto.customerId,
      renewalContractId: dto.renewalContractId,
      renewalTermEnd: dto.renewalTermEnd,
      ...loss.value,
      ...(stageRefs.value.won ? { wonAt: new Date() } : {}),
    })

    if (!result.ok) {
      auditMutation({
        entity: 'crm_opportunity',
        action: 'create',
        actorId,
        outcome: 'failure',
        reason: result.error.code,
      })
      return result
    }

    auditMutation({
      entity: 'crm_opportunity',
      action: 'create',
      actorId,
      targetId: result.value.id,
      meta: routed ? { ownerStrategy: routed.strategy } : undefined,
    })
    if (routed) {
      CrmOpportunityOwnerService.notifyRouted({
        workspaceId,
        opportunity: result.value,
        routed,
        actorId,
      })
    }

    // Same repository used by the post-creation add, so totals stay consistent.
    for (const item of linkedItems) {
      const created = await CrmOpportunityLineItemRepository.create({
        opportunityId: result.value.id,
        ...item,
      })
      if (!created.ok) return created
    }

    if (dto.customFields) {
      const applied = await applyCustomFieldValues(
        workspaceId,
        'OPPORTUNITY',
        result.value.id,
        dto.customFields,
      )
      if (!applied.ok) return applied
    }

    const merged = await withCustomFields(toCrmOpportunityDTO(result.value))
    if (!merged.ok) return merged

    void recordCrmActivity({
      workspaceId,
      actorUserId: actorId,
      entity: 'opportunity',
      event: 'created',
      record: merged.value,
    })

    void dispatchCrmWorkflowRecordEvent({
      workspaceId,
      actorUserId: actorId,
      entity: 'opportunity',
      event: 'created',
      record: merged.value,
    })

    void indexSearchDocument('crm-opportunity', workspaceId, merged.value.id)
    return ok(merged.value)
  },

  async update(
    actorId: string,
    workspaceId: string,
    opportunityId: string,
    dto: UpdateCrmOpportunityDTO,
  ): Promise<Result<CrmOpportunityDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const existing = await CrmOpportunityRepository.findById(
      opportunityId,
      workspaceId,
    )
    if (!existing.ok) return existing

    const stageRefs = await resolveStageForUpdate(
      workspaceId,
      existing.value.pipelineId,
      { pipelineId: dto.pipelineId, stageId: dto.stageId },
    )
    if (!stageRefs.ok) return stageRefs
    const wonAt = nextWonAt(stageRefs.value, existing.value.wonAt)

    // Health score (nov-health-scores): remember when the deal moved or
    // changed contact; a no-op write must not count as a change.
    const stageChanged =
      stageRefs.value !== null &&
      stageRefs.value.stageId !== existing.value.stageId
    const contactChanged =
      dto.pointOfContactId !== undefined &&
      existing.value.pointOfContactId !== null &&
      dto.pointOfContactId !== existing.value.pointOfContactId

    const needsCurrentStage =
      stageChanged ||
      dto.lossReason !== undefined ||
      dto.leadId !== undefined ||
      dto.productId !== undefined
    const currentStage = needsCurrentStage
      ? await CrmPipelineStageRepository.findById(
          existing.value.stageId,
          existing.value.pipelineId,
        )
      : null
    const currentCategory = currentStage?.ok
      ? currentStage.value.category
      : null
    const currentlyLost = currentCategory === 'LOST'
    const loss = lossForUpdate(
      stageRefs.value,
      stageChanged,
      currentlyLost,
      dto,
    )
    if (!loss.ok) return loss

    const willBeOpen = stageRefs.value
      ? !stageRefs.value.won && !stageRefs.value.lost
      : currentCategory === 'OPEN'
    if (
      dto.leadId !== undefined ||
      dto.productId !== undefined ||
      (stageChanged && willBeOpen)
    ) {
      const linkage = await resolveLeadAndProduct(workspaceId, {
        leadId: dto.leadId !== undefined ? dto.leadId : existing.value.leadId,
        productId:
          dto.productId !== undefined
            ? dto.productId
            : existing.value.productId,
        open: willBeOpen,
        allowDuplicateProduct:
          dto.allowDuplicateProduct ||
          skipsLeadProductGuard(existing.value.kind),
        excludeId: opportunityId,
      })
      if (!linkage.ok) return linkage
    }

    const links = await assertLinkedRecords(
      workspaceId,
      {
        companyId: dto.companyId,
        personId: dto.pointOfContactId,
        memberId: dto.ownerId,
      },
      {
        companyId: existing.value.companyId,
        personId: existing.value.pointOfContactId,
        memberId: existing.value.ownerId,
      },
    )
    if (!links.ok) return links

    const result = await CrmOpportunityRepository.update(opportunityId, {
      name: dto.name,
      amount: dto.amount,
      probability: dto.probability,
      closeDate: dto.closeDate,
      pipelineId: stageRefs.value?.pipelineId,
      stageId: stageRefs.value?.stageId,
      companyId: dto.companyId,
      leadId: dto.leadId,
      productId: dto.productId,
      pointOfContactId: dto.pointOfContactId,
      ownerId: dto.ownerId,
      ...(dto.ownerId !== undefined && dto.ownerId !== existing.value.ownerId
        ? { ownerStrategy: null }
        : {}),
      source: dto.source,
      updatedById: actorId,
      ...loss.value,
      ...(wonAt !== undefined ? { wonAt } : {}),
      ...(stageChanged ? { stageChangedAt: new Date() } : {}),
      ...(contactChanged ? { contactChangedAt: new Date() } : {}),
    })
    if (!result.ok) return result

    auditMutation({
      entity: 'crm_opportunity',
      action: 'update',
      actorId,
      targetId: opportunityId,
      meta: { fields: Object.keys(dto) },
    })
    void emitCrmOpportunityStageWebhooks({
      workspaceId,
      before: existing.value,
      after: result.value,
      actorId,
    })
    if (stageChanged && stageRefs.value?.won) {
      void CrmLeadFunnelTrigger.fire(
        { workspaceId, leadId: result.value.leadId, opportunityId },
        'SALE_CONFIRMED',
        'opportunity_stage',
        opportunityId,
      )
    } else if (stageChanged && stageRefs.value?.lost) {
      void CrmLeadFunnelTrigger.fire(
        { workspaceId, leadId: result.value.leadId, opportunityId },
        'SALE_LOST',
        'opportunity_stage',
        opportunityId,
        result.value.lossReason
          ? {
              lossReason: result.value.lossReason,
              lossDetail: result.value.lossDetail,
              lossResumeAt: result.value.lossResumeAt,
            }
          : undefined,
      )
    }

    if (stageChanged && result.value.customerId) {
      await CrmCustomerGrowthHooks.onOpportunityStageChange({
        workspaceId,
        before: existing.value,
        after: result.value,
        won: Boolean(stageRefs.value?.won),
        lost: Boolean(stageRefs.value?.lost),
        actorId,
      })
    }

    if (dto.customFields) {
      const applied = await applyCustomFieldValues(
        workspaceId,
        'OPPORTUNITY',
        opportunityId,
        dto.customFields,
      )
      if (!applied.ok) return applied
    }

    const updatedMerged = await withCustomFields(
      toCrmOpportunityDTO(result.value),
    )
    if (!updatedMerged.ok) return updatedMerged

    void recordCrmActivity({
      workspaceId,
      actorUserId: actorId,
      entity: 'opportunity',
      event: 'updated',
      record: updatedMerged.value,
    })

    void dispatchCrmWorkflowRecordEvent({
      workspaceId,
      actorUserId: actorId,
      entity: 'opportunity',
      event: 'updated',
      record: updatedMerged.value,
    })

    if (
      result.value.ownerId &&
      result.value.ownerId !== existing.value.ownerId
    ) {
      void notifyCrmOpportunityAssigned({
        workspaceId,
        opportunity: result.value,
        ownerId: result.value.ownerId,
        actorId,
      })
    }

    void indexSearchDocument('crm-opportunity', workspaceId, opportunityId)
    return ok(updatedMerged.value)
  },

  /**
   * Reopens a LOST opportunity: back to the pipeline's first OPEN stage (or
   * the chosen OPEN one), loss data cleared, previous loss kept in
   * `crm_opportunity_reopenings`. Same webhooks as any other stage move.
   */
  async reopen(
    actorId: string,
    workspaceId: string,
    opportunityId: string,
    dto: ReopenCrmOpportunityDTO,
  ): Promise<Result<CrmOpportunityDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const existing = await CrmOpportunityRepository.findById(
      opportunityId,
      workspaceId,
    )
    if (!existing.ok) return existing

    const currentStage = await CrmPipelineStageRepository.findById(
      existing.value.stageId,
      existing.value.pipelineId,
    )
    if (!currentStage.ok) return currentStage
    if (currentStage.value.category !== 'LOST') {
      return err(crmOpportunityReopenNotAllowed())
    }

    let toStageId: string
    if (dto.stageId) {
      const chosen = await CrmPipelineStageRepository.findById(
        dto.stageId,
        existing.value.pipelineId,
      )
      if (!chosen.ok) return chosen
      if (chosen.value.category !== 'OPEN') {
        return err(badRequest('Escolha uma etapa aberta para reabrir'))
      }
      toStageId = chosen.value.id
    } else {
      const first = await firstOpenStageOf(
        workspaceId,
        existing.value.pipelineId,
      )
      if (!first.ok) return first
      toStageId = first.value.id
    }

    const guard = await resolveLeadAndProduct(workspaceId, {
      leadId: existing.value.leadId,
      productId: existing.value.productId,
      open: true,
      allowDuplicateProduct: dto.allowDuplicateProduct,
      excludeId: opportunityId,
    })
    if (!guard.ok) return guard

    const reopened = await CrmOpportunityRepository.reopen(opportunityId, {
      workspaceId,
      reason: dto.reason,
      fromStageId: existing.value.stageId,
      toStageId,
      pipelineId: existing.value.pipelineId,
      reopenedById: actorId,
    })
    if (!reopened.ok) {
      auditMutation({
        entity: 'crm_opportunity',
        action: 'update',
        actorId,
        targetId: opportunityId,
        outcome: 'failure',
        reason: reopened.error.code,
        meta: { reopened: true },
      })
      return reopened
    }
    if (!reopened.value) return err(crmOpportunityReopenNotAllowed())

    auditMutation({
      entity: 'crm_opportunity',
      action: 'update',
      actorId,
      targetId: opportunityId,
      meta: {
        reopened: true,
        toStageId,
        previousStageId: existing.value.stageId,
        previousLossReason: existing.value.lossReason,
      },
    })
    void emitCrmOpportunityStageWebhooks({
      workspaceId,
      before: existing.value,
      after: reopened.value,
      actorId,
    })
    void notifyCrmOpportunityReopened({
      workspaceId,
      opportunity: reopened.value,
      ownerId: reopened.value.ownerId,
      actorId,
      reason: dto.reason,
    })

    const merged = await withCustomFields(toCrmOpportunityDTO(reopened.value))
    if (!merged.ok) return merged

    void recordCrmActivity({
      workspaceId,
      actorUserId: actorId,
      entity: 'opportunity',
      event: 'updated',
      record: merged.value,
    })
    void dispatchCrmWorkflowRecordEvent({
      workspaceId,
      actorUserId: actorId,
      entity: 'opportunity',
      event: 'updated',
      record: merged.value,
    })
    void indexSearchDocument('crm-opportunity', workspaceId, opportunityId)
    return ok(merged.value)
  },

  async listReopenings(
    actorId: string,
    workspaceId: string,
    opportunityId: string,
  ): Promise<Result<CrmOpportunityReopeningDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const existing = await CrmOpportunityRepository.findById(
      opportunityId,
      workspaceId,
    )
    if (!existing.ok) return existing

    const result = await CrmOpportunityRepository.listReopenings(opportunityId)
    if (!result.ok) return result
    return ok(result.value.map(toCrmOpportunityReopeningDTO))
  },

  async remove(
    actorId: string,
    workspaceId: string,
    opportunityId: string,
  ): Promise<Result<void>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'DELETE',
    })
    if (!membership.ok) return membership

    const existing = await CrmOpportunityRepository.findById(
      opportunityId,
      workspaceId,
    )
    if (!existing.ok) return existing

    const result = await CrmOpportunityRepository.softDelete(opportunityId)
    if (!result.ok) return result

    auditMutation({
      entity: 'crm_opportunity',
      action: 'delete',
      actorId,
      targetId: opportunityId,
    })

    void recordCrmActivity({
      workspaceId,
      actorUserId: actorId,
      entity: 'opportunity',
      event: 'deleted',
      record: toCrmOpportunityDTO(existing.value),
    })

    void dispatchCrmWorkflowRecordEvent({
      workspaceId,
      actorUserId: actorId,
      entity: 'opportunity',
      event: 'deleted',
      record: toCrmOpportunityDTO(existing.value),
    })

    void indexSearchDocument('crm-opportunity', workspaceId, opportunityId)
    return ok(undefined)
  },

  async reorderInStage(
    actorId: string,
    workspaceId: string,
    stageId: string,
    orderedIds: string[],
  ): Promise<Result<void>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    return CrmOpportunityRepository.reorderInStage(
      workspaceId,
      stageId,
      orderedIds,
    )
  },

  async reorder(
    actorId: string,
    workspaceId: string,
    orderedIds: string[],
  ): Promise<Result<void>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    return CrmOpportunityRepository.reorder(workspaceId, orderedIds)
  },
}

export const CrmOpportunityLineItemService = {
  async list(
    actorId: string,
    workspaceId: string,
    opportunityId: string,
  ): Promise<Result<CrmOpportunityLineItemDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const opportunity = await CrmOpportunityRepository.findById(
      opportunityId,
      workspaceId,
    )
    if (!opportunity.ok) return opportunity

    const result =
      await CrmOpportunityLineItemRepository.listByOpportunity(opportunityId)
    if (!result.ok) return result

    return ok(result.value.map(toCrmOpportunityLineItemDTO))
  },

  async create(
    actorId: string,
    workspaceId: string,
    opportunityId: string,
    dto: CreateCrmOpportunityLineItemDTO,
  ): Promise<Result<CrmOpportunityLineItemDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'CREATE',
    })
    if (!membership.ok) return membership

    const opportunity = await CrmOpportunityRepository.findById(
      opportunityId,
      workspaceId,
    )
    if (!opportunity.ok) return opportunity

    if (dto.productId && !opportunity.value.productId) {
      const free = await resolveLeadAndProduct(workspaceId, {
        leadId: opportunity.value.leadId,
        productId: dto.productId,
        open: true,
        excludeId: opportunityId,
      })
      if (free.ok) {
        await CrmOpportunityRepository.update(opportunityId, {
          productId: dto.productId,
        })
      }
    }

    const result = await CrmOpportunityLineItemRepository.create({
      opportunityId,
      productId: dto.productId,
      name: dto.name,
      quantity: dto.quantity,
      unitPrice: dto.unitPrice,
      discountPct: dto.discountPct,
      billingType: dto.billingType,
    })

    if (!result.ok) {
      auditMutation({
        entity: 'crm_opportunity_line_item',
        action: 'create',
        actorId,
        outcome: 'failure',
        reason: result.error.code,
      })
      return result
    }

    auditMutation({
      entity: 'crm_opportunity_line_item',
      action: 'create',
      actorId,
      targetId: result.value.id,
    })

    return ok(toCrmOpportunityLineItemDTO(result.value))
  },

  async update(
    actorId: string,
    workspaceId: string,
    opportunityId: string,
    lineItemId: string,
    dto: UpdateCrmOpportunityLineItemDTO,
  ): Promise<Result<CrmOpportunityLineItemDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const opportunity = await CrmOpportunityRepository.findById(
      opportunityId,
      workspaceId,
    )
    if (!opportunity.ok) return opportunity

    const existing = await CrmOpportunityLineItemRepository.findById(
      lineItemId,
      opportunityId,
    )
    if (!existing.ok) return existing

    // Trocar o produto atualiza o item no lugar (sem apagar/recriar), usando o
    // snapshot do produto para os campos que o cliente não enviou.
    let data = dto
    if (dto.productId && dto.productId !== existing.value.productId) {
      const product = await CrmProductRepository.findById(
        dto.productId,
        workspaceId,
      )
      if (!product.ok) return product
      data = {
        ...dto,
        name: dto.name ?? product.value.name,
        unitPrice: dto.unitPrice ?? Number(product.value.unitPrice),
        billingType: dto.billingType ?? product.value.billingType,
      }
    }

    const result = await CrmOpportunityLineItemRepository.update(
      lineItemId,
      data,
    )
    if (!result.ok) return result

    auditMutation({
      entity: 'crm_opportunity_line_item',
      action: 'update',
      actorId,
      targetId: lineItemId,
      meta: { fields: Object.keys(dto) },
    })

    return ok(toCrmOpportunityLineItemDTO(result.value))
  },

  async remove(
    actorId: string,
    workspaceId: string,
    opportunityId: string,
    lineItemId: string,
  ): Promise<Result<void>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'DELETE',
    })
    if (!membership.ok) return membership

    const opportunity = await CrmOpportunityRepository.findById(
      opportunityId,
      workspaceId,
    )
    if (!opportunity.ok) return opportunity

    const existing = await CrmOpportunityLineItemRepository.findById(
      lineItemId,
      opportunityId,
    )
    if (!existing.ok) return existing

    const result = await CrmOpportunityLineItemRepository.delete(lineItemId)
    if (!result.ok) return result

    auditMutation({
      entity: 'crm_opportunity_line_item',
      action: 'delete',
      actorId,
      targetId: lineItemId,
    })

    return ok(undefined)
  },
}
