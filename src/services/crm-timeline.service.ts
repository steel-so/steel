import 'server-only'
import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import { CrmActivityRepository } from '@/src/repositories/crm-activity.repository'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'

export type CrmTimelineContactKind = 'CALL' | 'WHATSAPP'

export type CrmTimelineSubject =
  | { leadId: string }
  | { personId: string }
  | { companyId: string }
  | { opportunityId: string }

export interface CrmTimelineContactEvent {
  kind: CrmTimelineContactKind
  subject: CrmTimelineSubject
  /** Number the contact was started with, as stored on the record. */
  phone: string
  conversationId?: string
}

const KIND_ACTION = {
  CALL: 'CALL_STARTED',
  WHATSAPP: 'WHATSAPP_STARTED',
} as const

const KIND_SUMMARY = {
  CALL: 'iniciou uma ligação pela plataforma',
  WHATSAPP: 'iniciou uma conversa no WhatsApp da plataforma',
} as const

type ActivitySubject = Exclude<CrmTimelineSubject, { leadId: string }>

function activityTarget(subject: ActivitySubject) {
  if ('personId' in subject) {
    return {
      entity: 'person',
      id: subject.personId,
      personId: subject.personId,
    }
  }
  if ('companyId' in subject) {
    return {
      entity: 'company',
      id: subject.companyId,
      companyId: subject.companyId,
    }
  }
  return {
    entity: 'opportunity',
    id: subject.opportunityId,
    opportunityId: subject.opportunityId,
  }
}

/**
 * Puts a started call or WhatsApp conversation on the timeline of the record
 * it came from: a lead keeps it as a contact attempt (the "Atividades" of the
 * lead), a person, company or deal as a CRM activity. Best effort: it never
 * fails the action that triggered it and notifies nobody.
 */
export const CrmTimelineService = {
  async record(
    workspaceId: string,
    actorId: string,
    event: CrmTimelineContactEvent,
  ): Promise<void> {
    const subject = event.subject
    const failed = (code: string) =>
      logger.warn(
        'crm.timeline.record_failed',
        logFields(
          { component: 'CrmTimelineService', workspaceId },
          { kind: event.kind, code },
        ),
      )

    if ('leadId' in subject) {
      const attempt = await CrmLeadRepository.createContactAttempt({
        leadId: subject.leadId,
        workspaceId,
        createdById: actorId,
        contactedWith: event.phone,
        channel: event.kind === 'CALL' ? 'PHONE' : 'WHATSAPP',
        outcome: 'ATTEMPTED',
        occurredAt: new Date(),
        note: event.conversationId
          ? `Conversa ${event.conversationId}`
          : undefined,
      })
      if (!attempt.ok) failed(attempt.error.code)
      return
    }

    const target = activityTarget(subject)
    const activity = await CrmActivityRepository.record({
      workspaceId,
      actorUserId: actorId,
      action: KIND_ACTION[event.kind],
      entity: target.entity,
      entityId: target.id,
      personId: 'personId' in target ? target.personId : undefined,
      companyId: 'companyId' in target ? target.companyId : undefined,
      opportunityId:
        'opportunityId' in target ? target.opportunityId : undefined,
      summary: `${KIND_SUMMARY[event.kind]} (${event.phone})`,
    })
    if (!activity.ok) failed(activity.error.code)
  },
}
