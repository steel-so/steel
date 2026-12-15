import type { CrmLead, CrmLeadStage, Prisma } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import { crmLeadStageEventNotRevertible, databaseError } from '@/src/errors'
import {
  CRM_LEAD_AUTOMATION_EVENTS,
  CRM_LEAD_STAGE_LABELS,
  isClosedLeadStage,
  isStageAfter,
} from '@/src/lib/crm-funnel'
import type { CrmLeadLossInput } from '@/src/lib/crm-lead-loss'
import type { CrmOpportunityLossReasonValue } from '@/src/lib/crm-opportunity-loss-reason'
import { err, ok, type Result } from '@/src/lib/result'
import { indexSearchDocument } from '@/src/lib/search/index-hooks'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadStageEventRepository } from '@/src/repositories/crm-lead-stage-event.repository'
import { CrmOpportunityRepository } from '@/src/repositories/crm-opportunity.repository'
import { assertModuleEnabled, assertModuleMember } from './authz'
import { emitLeadUpdated, resolvePersonForLead } from './crm-lead.service'
import { ensureCustomerForWonLead } from './crm-lead-customer-hook'
import {
  announceLeadClosed,
  closingFieldsFor,
  lostFieldsFor,
  revertStageEvent,
} from './crm-lead-stage.service'
import {
  notifyCrmLeadQualified,
  notifyCrmStageAutoChanged,
} from './crm-notification-helpers'
import { CrmPipelineService } from './crm-pipeline.service'
import { CrmSettingsService } from './crm-settings.service'

export type LeadAutomationEvent =
  | 'LEARN_MORE_CLICK'
  | 'COMMERCIAL_INTEREST'
  | 'SERVICE_STARTED'
  | 'DEMO_SCHEDULED'
  | 'DEMO_DONE'
  | 'PROPOSAL_SENT'
  | 'PROPOSAL_AWAITING_APPROVAL'
  | 'SALE_CONFIRMED'
  | 'SALE_LOST'

/** Keeps the settings list of events in step with the contract above. */
export const LEAD_AUTOMATION_EVENTS: readonly LeadAutomationEvent[] =
  CRM_LEAD_AUTOMATION_EVENTS

export interface LeadAutomationInput {
  workspaceId: string
  leadId: string
  event: LeadAutomationEvent
  source: string
  refId?: string
  /** The opportunity behind a `SALE_CONFIRMED`, so its contracts follow the customer. */
  opportunityId?: string
  /** Why the sale was lost: `SALE_LOST` needs it unless the source is a lack of response. */
  lossReason?: CrmOpportunityLossReasonValue
  lossDetail?: string | null
  lossResumeAt?: Date | null
}

/** Event recorded in the history when a workflow node moves the stage. */
export const WORKFLOW_ACTION_EVENT = 'WORKFLOW_ACTION'

/** One forward move under the manager limits: a funnel event or an explicit workflow move. */
interface StageMoveRequest extends Omit<LeadAutomationInput, 'event'> {
  event: LeadAutomationEvent | typeof WORKFLOW_ACTION_EVENT
  target: CrmLeadStage
  /** Runs every gate and stops before writing, answering `dry-run`. */
  dryRun?: boolean
}

export interface WorkflowStageMoveInput {
  workspaceId: string
  leadId: string
  stage: CrmLeadStage
  source: string
  refId: string
  dryRun?: boolean
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Automations that only know the lead went silent: their loss reason is implied. */
const NO_RESPONSE_SOURCES: readonly string[] = ['no_response']

/**
 * Source of the one close that needs no confirmation: a clear commercial
 * refusal read from the customer's WhatsApp message (`SALE_LOST`, reason
 * "Falta de interesse"). It skips only the stage ceiling; every other gate
 * (automation on, closed lead, daily limit, manual edits) still applies.
 */
export const COMMERCIAL_REFUSAL_SOURCE = 'commercial_refusal'

/** Stage each event brings the lead to (COMMERCIAL_INTEREST: the floor). */
const TARGET_STAGE: Record<LeadAutomationEvent, CrmLeadStage> = {
  LEARN_MORE_CLICK: 'QUALIFIED',
  COMMERCIAL_INTEREST: 'QUALIFIED',
  SERVICE_STARTED: 'IN_SERVICE',
  DEMO_SCHEDULED: 'DEMO_SCHEDULED',
  DEMO_DONE: 'DEMO_DONE',
  PROPOSAL_SENT: 'PROPOSAL_SENT',
  PROPOSAL_AWAITING_APPROVAL: 'AWAITING_APPROVAL',
  SALE_CONFIRMED: 'WON',
  SALE_LOST: 'LOST',
}

type Outcome = Result<{ applied: boolean; reason?: string }>

const skipped = (reason: string): Outcome => ok({ applied: false, reason })

function lossFor(input: StageMoveRequest): CrmLeadLossInput | null {
  if (input.lossReason) {
    return {
      lossReason: input.lossReason,
      lossDetail: input.lossDetail,
      lossResumeAt: input.lossResumeAt,
    }
  }
  return NO_RESPONSE_SOURCES.includes(input.source)
    ? { lossReason: 'NO_RESPONSE' }
    : null
}

/** The user the workflow and notification pipeline attribute the move to. */
const attributedUser = (lead: CrmLead) => lead.ownerId ?? lead.createdById

async function createOpportunityFor(
  workspaceId: string,
  lead: CrmLead,
): Promise<Result<{ id: string } | null>> {
  const existing = await CrmOpportunityRepository.findFirstByLead(
    lead.id,
    workspaceId,
  )
  if (!existing.ok) return existing
  if (existing.value) return ok(null)

  const stage = await CrmPipelineService.resolveDefaultStage(workspaceId)
  if (!stage.ok) return stage

  const created = await CrmOpportunityRepository.create({
    workspaceId,
    createdById: attributedUser(lead),
    name: lead.company ? `${lead.company} — ${lead.name}` : lead.name,
    pipelineId: stage.value.pipelineId,
    stageId: stage.value.stageId,
    companyId: lead.companyId ?? undefined,
    ownerId: lead.ownerId ?? undefined,
    leadId: lead.id,
    source: 'funnel-automation',
  })
  if (!created.ok) return created
  return ok({ id: created.value.id })
}

async function apply(input: StageMoveRequest): Promise<Outcome> {
  const { workspaceId, leadId, event, target } = input

  const settings = await CrmSettingsService.resolve(workspaceId)
  if (!settings.ok) return settings
  if (!settings.value.funnelAutomationEnabled) {
    return skipped('automation-disabled')
  }
  if (settings.value.funnelAutomationDisabledEvents.includes(event)) {
    return skipped('event-disabled')
  }

  const crm = await assertModuleEnabled(workspaceId, 'CRM')
  if (!crm.ok) return skipped('crm-module-disabled')

  const found = await CrmLeadRepository.findById(leadId, workspaceId)
  if (!found.ok) return found
  const lead = found.value

  if (isClosedLeadStage(lead.stage)) return skipped('lead-closed')

  const refusalClose =
    input.event === 'SALE_LOST' &&
    input.source === COMMERCIAL_REFUSAL_SOURCE &&
    input.lossReason === 'NO_INTEREST'
  if (refusalClose) {
    // A person's own call (temperature or stage) wins over the detector.
    if (lead.temperatureManual) return skipped('manual-classification')
    const history = await CrmLeadStageEventRepository.listByLead(
      leadId,
      workspaceId,
    )
    if (!history.ok) return history
    if (history.value[0]?.mode === 'MANUAL') return skipped('manual-stage')
  }

  const createsOpportunity = event === 'COMMERCIAL_INTEREST'
  const advances = isStageAfter(target, lead.stage)
  if (!advances && !createsOpportunity) return skipped('not-forward')

  if (
    advances &&
    !refusalClose &&
    isStageAfter(target, settings.value.funnelAutomationMaxStage)
  ) {
    return skipped(
      isClosedLeadStage(target) ? 'requires-confirmation' : 'beyond-max-stage',
    )
  }

  const loss = target === 'LOST' ? lossFor(input) : null
  if (target === 'LOST' && !loss) {
    logger.warn('crm.lead_automation.loss_reason_missing', {
      workspaceId,
      leadId,
      source: input.source,
    })
    return skipped('loss-reason-required')
  }

  const refId = input.refId ?? null
  const done = await CrmLeadStageEventRepository.findAutomaticByKey(
    leadId,
    event,
    refId,
  )
  if (!done.ok) return done
  if (done.value) return skipped('already-applied')

  const recent = await CrmLeadStageEventRepository.countAutomaticSince(
    leadId,
    new Date(Date.now() - DAY_MS),
  )
  if (!recent.ok) return recent
  if (recent.value >= settings.value.funnelAutomationMaxPerLeadPerDay) {
    return skipped('daily-limit')
  }
  if (input.dryRun) return skipped('dry-run')

  const data: Prisma.CrmLeadUncheckedUpdateInput = {}
  const snapshot: Record<string, unknown> = {}
  let createdOpportunityId: string | undefined

  if (advances) data.stage = target
  if (target === 'WON') {
    const resolved = await resolvePersonForLead(
      workspaceId,
      attributedUser(lead),
      lead,
    )
    if (!resolved.ok) return resolved
    Object.assign(data, closingFieldsFor('WON'), {
      convertedPersonId: resolved.value.person.id,
    })
    if (resolved.value.created) {
      snapshot.createdPersonId = resolved.value.person.id
    }
  } else if (loss) {
    Object.assign(data, lostFieldsFor(loss))
  }

  if (createsOpportunity) {
    const opportunity = await createOpportunityFor(workspaceId, lead)
    if (!opportunity.ok) return opportunity
    if (opportunity.value) {
      createdOpportunityId = opportunity.value.id
      snapshot.createdOpportunityId = createdOpportunityId
    } else if (!advances) {
      return skipped('opportunity-exists')
    }
  }

  const moved = await CrmLeadRepository.moveStage(leadId, data, {
    mode: 'AUTOMATIC',
    event,
    source: input.source,
    refId,
    actorId: null,
    snapshot,
  })
  if (!moved.ok) return moved
  const after = moved.value

  auditMutation({
    entity: 'crm_lead',
    action: 'update',
    actorId: null,
    targetId: leadId,
    meta: {
      actor: 'system',
      automation: event,
      source: input.source,
      refId,
      from: lead.stage,
      to: after.stage,
      createdOpportunityId,
    },
  })

  if (after.stage !== lead.stage) {
    emitLeadUpdated(workspaceId, attributedUser(lead), lead, after, [
      'stage',
      'closeResult',
      'convertedPersonId',
    ])
    announceLeadClosed(workspaceId, after, attributedUser(lead))
    if (after.stage === 'WON') {
      void ensureCustomerForWonLead({
        workspaceId,
        leadId,
        opportunityId: input.opportunityId,
        actorId: null,
      })
    }
  }
  if (settings.value.funnelNotifyOwner) {
    const stored = await CrmLeadStageEventRepository.findAutomaticByKey(
      leadId,
      event,
      refId,
    )
    if (stored.ok && stored.value) {
      void notifyCrmStageAutoChanged({
        workspaceId,
        leadId,
        leadName: after.name,
        ownerId: after.ownerId,
        fromStageLabel: CRM_LEAD_STAGE_LABELS[lead.stage],
        toStageLabel: CRM_LEAD_STAGE_LABELS[after.stage],
        reason: event,
        historyId: stored.value.id,
      })
    }
  }
  if (after.stage === 'QUALIFIED' && lead.stage !== 'QUALIFIED') {
    void notifyCrmLeadQualified({
      workspaceId,
      leadId,
      leadName: after.name,
      ownerId: after.ownerId,
      score: after.score,
    })
  }
  void indexSearchDocument('crm-lead', workspaceId, leadId)
  return ok({ applied: true })
}

async function applySafely(input: StageMoveRequest): Promise<Outcome> {
  try {
    return await apply(input)
  } catch (error) {
    logger.error('crm.lead_automation.failed', {
      workspaceId: input.workspaceId,
      leadId: input.leadId,
      event: input.event,
      cause: error instanceof Error ? error.message : String(error),
    })
    return err(databaseError('Failed to apply the lead automation'))
  }
}

export const CrmLeadAutomationService = {
  /**
   * Reports a funnel event for a lead and, when the workspace's limits allow
   * it, moves the lead forward. Never throws and never fails the caller's own
   * work: skips come back as `applied: false` with the reason. Safe to call
   * fire-and-forget.
   */
  async trigger(input: LeadAutomationInput): Promise<Outcome> {
    return applySafely({ ...input, target: TARGET_STAGE[input.event] })
  },

  /**
   * Moves a lead to an open stage the manager chose in a workflow node. Same
   * rules as `trigger` (forward only, automation on, stage ceiling, daily
   * limit, idempotent per `refId`), recorded as a `WORKFLOW_ACTION` history
   * entry and announced once through `STAGE_AUTO_CHANGED`. Closing stages are
   * never moved here: they need a person's confirmation.
   */
  async moveTo(input: WorkflowStageMoveInput): Promise<Outcome> {
    if (isClosedLeadStage(input.stage)) return skipped('requires-confirmation')
    const { stage, ...rest } = input
    return applySafely({ ...rest, event: WORKFLOW_ACTION_EVENT, target: stage })
  },

  /**
   * Undoes an automatic move: restores the stage (and closing fields) the
   * lead had before and archives the opportunity or person the move
   * created. The same event is never re-applied afterwards.
   */
  async revert(
    actorId: string,
    workspaceId: string,
    stageEventId: string,
  ): Promise<Result<void>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const event = await CrmLeadStageEventRepository.findById(
      stageEventId,
      workspaceId,
    )
    if (!event.ok) return event
    if (event.value.mode !== 'AUTOMATIC') {
      return err(
        crmLeadStageEventNotRevertible(
          'Só mudanças automáticas são desfeitas por aqui',
        ),
      )
    }

    const reverted = await revertStageEvent(actorId, workspaceId, event.value)
    if (!reverted.ok) return reverted
    return ok(undefined)
  },
}
