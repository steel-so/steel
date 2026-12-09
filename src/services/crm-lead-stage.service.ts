import type { CrmLead, CrmLeadStageEvent, Prisma } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import {
  crmLeadStageEventNotRevertible,
  crmLeadStageTransitionInvalid,
  validationError,
} from '@/src/errors'
import { isClosedLeadStage } from '@/src/lib/crm-funnel'
import {
  CRM_LEAD_LOSS_CLEARED,
  type CrmLeadLossInput,
  crmLeadLossColumns,
} from '@/src/lib/crm-lead-loss'
import { err, ok, type Result } from '@/src/lib/result'
import { indexSearchDocument } from '@/src/lib/search/index-hooks'
import { crmLeadDealData } from '@/src/lib/webhooks/payloads'
import {
  toCrmLeadDTO,
  toCrmLeadStageEventDTO,
} from '@/src/mappers/crm-lead.mapper'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadStageEventRepository } from '@/src/repositories/crm-lead-stage-event.repository'
import type { MoveCrmLeadStageDTO } from '@/src/schemas/crm-lead.schema'
import type { CrmLeadDTO, CrmLeadStageEventDTO } from '@/types/crm-lead'
import { assertModuleMember } from './authz'
import { recordCrmActivity } from './crm-activity-recorder'
import { emitLeadUpdated, resolvePersonForLead } from './crm-lead.service'
import { ensureCustomerForWonLead } from './crm-lead-customer-hook'
import { notifyCrmDealClosed } from './crm-notifications'
import { emitWebhookEvent } from './webhook-emitter'

/** Fields a move may rewrite, so the way back can restore them. */
const CLOSING_FIELDS_CLEARED = {
  closeResult: null,
  closedAt: null,
  contractSignedAt: null,
  billingType: null,
  closedAmount: null,
  ...CRM_LEAD_LOSS_CLEARED,
} as const

/** Closing fields for a move to `stage` (WON sets them, any other clears). */
export function closingFieldsFor(
  stage: Exclude<CrmLead['stage'], 'LOST'>,
): Prisma.CrmLeadUncheckedUpdateInput {
  if (stage === 'WON') {
    return {
      ...CLOSING_FIELDS_CLEARED,
      closeResult: 'WON',
      closedAt: new Date(),
    }
  }
  return { ...CLOSING_FIELDS_CLEARED }
}

/** Closing fields of a lead lost for `loss`. */
export function lostFieldsFor(
  loss: CrmLeadLossInput,
): Prisma.CrmLeadUncheckedUpdateInput {
  return {
    ...CLOSING_FIELDS_CLEARED,
    closeResult: 'LOST',
    closedAt: new Date(),
    ...crmLeadLossColumns(loss),
  }
}

/**
 * Side effects of a lead that just became WON or LOST, for the moves that do
 * not go through `closeWon`/`closeLost`: the in-app and Slack notification
 * and the outbound webhook. Fire-and-forget.
 */
export function announceLeadClosed(
  workspaceId: string,
  lead: CrmLead,
  actorId: string,
): void {
  if (lead.stage !== 'WON' && lead.stage !== 'LOST') return
  void notifyCrmDealClosed({ workspaceId, lead, result: lead.stage, actorId })
  void emitWebhookEvent(
    workspaceId,
    lead.stage === 'WON' ? 'crm.deal.won' : 'crm.deal.lost',
    () => crmLeadDealData({ lead, actorId }),
  )
}

function asDate(value: unknown): Date | null {
  return typeof value === 'string' ? new Date(value) : null
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

/** The lead fields captured before the move, ready to write back. */
function restoreFromSnapshot(
  snapshot: Record<string, unknown>,
): Prisma.CrmLeadUncheckedUpdateInput {
  return {
    stage: snapshot.stage as CrmLead['stage'],
    closeResult: (snapshot.closeResult as CrmLead['closeResult']) ?? null,
    closedAt: asDate(snapshot.closedAt),
    contractSignedAt: asDate(snapshot.contractSignedAt),
    billingType: (snapshot.billingType as CrmLead['billingType']) ?? null,
    closedAmount: asString(snapshot.closedAmount),
    lostReason: asString(snapshot.lostReason),
    lostNote: asString(snapshot.lostNote),
    retryAt: asDate(snapshot.retryAt),
    lossReason:
      (snapshot.lossReason as CrmLead['lossReason'] | undefined) ?? null,
    lossDetail: asString(snapshot.lossDetail),
    lossResumeAt: asDate(snapshot.lossResumeAt),
    convertedPersonId: asString(snapshot.convertedPersonId),
  }
}

/**
 * Undoes one stage event: restores the lead as the event captured it and
 * archives what the move created. Shared by the manual route and by
 * `CrmLeadAutomationService.revert`; the caller has already authorized.
 */
export async function revertStageEvent(
  actorId: string,
  workspaceId: string,
  event: CrmLeadStageEvent,
): Promise<Result<CrmLeadDTO>> {
  if (event.revertedAt) {
    return err(crmLeadStageEventNotRevertible('Esta mudança já foi desfeita'))
  }
  if (event.source === 'revert') {
    return err(
      crmLeadStageEventNotRevertible('Um desfazer não pode ser desfeito'),
    )
  }
  const snapshot = (event.previousSnapshot ?? null) as Record<
    string,
    unknown
  > | null
  if (!snapshot || typeof snapshot.stage !== 'string') {
    return err(
      crmLeadStageEventNotRevertible(
        'Esta mudança não guardou o estado anterior do lead',
      ),
    )
  }

  const lead = await CrmLeadRepository.findById(event.leadId, workspaceId)
  if (!lead.ok) return lead

  const history = await CrmLeadStageEventRepository.listByLead(
    event.leadId,
    workspaceId,
  )
  if (!history.ok) return history
  const superseded = history.value.some(
    (other) =>
      other.id !== event.id &&
      other.createdAt > event.createdAt &&
      !other.revertedAt &&
      other.source !== 'revert',
  )
  if (superseded) {
    return err(
      crmLeadStageEventNotRevertible(
        'O lead mudou de etapa depois desta mudança; desfaça a mais recente primeiro',
      ),
    )
  }

  const restore = restoreFromSnapshot(snapshot)
  const reverted = await CrmLeadStageEventRepository.revert(event.id, {
    leadId: event.leadId,
    workspaceId,
    revertedById: actorId,
    restore,
    deleteOpportunityId: asString(snapshot.createdOpportunityId) ?? undefined,
    archivePersonId: asString(snapshot.createdPersonId) ?? undefined,
    undo: {
      fromStage: lead.value.stage,
      toStage: restore.stage as CrmLead['stage'],
    },
  })
  if (!reverted.ok) return reverted

  const after = await CrmLeadRepository.findById(event.leadId, workspaceId)
  if (!after.ok) return after

  auditMutation({
    entity: 'crm_lead',
    action: 'update',
    actorId,
    targetId: event.leadId,
    meta: {
      stageEventReverted: event.id,
      mode: event.mode,
      from: lead.value.stage,
      to: after.value.stage,
    },
  })
  emitLeadUpdated(workspaceId, actorId, lead.value, after.value, [
    'stage',
    'closeResult',
    'convertedPersonId',
  ])
  void indexSearchDocument('crm-lead', workspaceId, event.leadId)
  return ok(toCrmLeadDTO(after.value))
}

export const CrmLeadStageService = {
  async listEvents(
    actorId: string,
    workspaceId: string,
    leadId: string,
  ): Promise<Result<CrmLeadStageEventDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead

    const events = await CrmLeadStageEventRepository.listByLead(
      leadId,
      workspaceId,
    )
    if (!events.ok) return events
    return ok(events.value.map(toCrmLeadStageEventDTO))
  },

  /**
   * Manual move to any stage, skipping the gates of the stage actions. Moving
   * to WON converts the lead into a person (like `closeWon`); to LOST stamps
   * the loss; to an open stage clears the closing fields.
   */
  async move(
    actorId: string,
    workspaceId: string,
    leadId: string,
    dto: MoveCrmLeadStageDTO,
  ): Promise<Result<CrmLeadDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead
    if (lead.value.stage === dto.stage) {
      return err(crmLeadStageTransitionInvalid('O lead já está nesta etapa'))
    }

    let closing: Prisma.CrmLeadUncheckedUpdateInput
    if (dto.stage === 'LOST') {
      if (!dto.lossReason) {
        return err(validationError('Informe o motivo da perda'))
      }
      closing = lostFieldsFor({
        lossReason: dto.lossReason,
        lossDetail: dto.lossDetail,
        lossResumeAt: dto.lossResumeAt,
      })
    } else {
      closing = closingFieldsFor(dto.stage)
    }
    const data: Prisma.CrmLeadUncheckedUpdateInput = {
      stage: dto.stage,
      updatedById: actorId,
      ...closing,
    }
    const snapshot: Record<string, unknown> = {}
    let createdPersonId: string | undefined

    if (dto.stage === 'WON') {
      const resolved = await resolvePersonForLead(
        workspaceId,
        actorId,
        lead.value,
      )
      if (!resolved.ok) return resolved
      data.convertedPersonId = resolved.value.person.id
      if (resolved.value.created) {
        createdPersonId = resolved.value.person.id
        snapshot.createdPersonId = createdPersonId
      }
    }

    const moved = await CrmLeadRepository.moveStage(leadId, data, {
      mode: 'MANUAL',
      source: 'manual',
      actorId,
      snapshot,
    })
    if (!moved.ok) {
      auditMutation({
        entity: 'crm_lead',
        action: 'update',
        actorId,
        targetId: leadId,
        outcome: 'failure',
        reason: moved.error.code,
        meta: { stageMove: dto.stage },
      })
      return moved
    }

    auditMutation({
      entity: 'crm_lead',
      action: 'update',
      actorId,
      targetId: leadId,
      meta: { stageMove: true, from: lead.value.stage, to: dto.stage },
    })
    void recordCrmActivity({
      workspaceId,
      actorUserId: actorId,
      entity: 'lead',
      event: 'stage_changed',
      record: moved.value,
      fields: [`${lead.value.stage} → ${dto.stage}`],
    })
    emitLeadUpdated(workspaceId, actorId, lead.value, moved.value, [
      'stage',
      'closeResult',
      'convertedPersonId',
    ])
    if (isClosedLeadStage(dto.stage)) {
      announceLeadClosed(workspaceId, moved.value, actorId)
    }
    if (dto.stage === 'WON') {
      void ensureCustomerForWonLead({ workspaceId, leadId, actorId })
    }
    void indexSearchDocument('crm-lead', workspaceId, leadId)
    if (createdPersonId) {
      void indexSearchDocument('crm-person', workspaceId, createdPersonId)
    }
    return ok(toCrmLeadDTO(moved.value))
  },

  /**
   * Undo a stage event of the lead. Automatic moves can be undone by any CRM
   * editor; manual ones by whoever made them, or by a workspace manager.
   */
  async revert(
    actorId: string,
    workspaceId: string,
    leadId: string,
    eventId: string,
  ): Promise<Result<CrmLeadDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const event = await CrmLeadStageEventRepository.findById(
      eventId,
      workspaceId,
      leadId,
    )
    if (!event.ok) return event

    if (
      event.value.mode === 'MANUAL' &&
      event.value.actorId !== actorId &&
      !membership.value.isPrivileged
    ) {
      return err(
        crmLeadStageEventNotRevertible(
          'Só quem fez a mudança, ou um gestor, pode desfazê-la',
        ),
      )
    }

    return revertStageEvent(actorId, workspaceId, event.value)
  },
}
