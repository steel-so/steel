import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import { conflict, validationError } from '@/src/errors'
import { err, ok, type Result } from '@/src/lib/result'
import { toCrmCalendarEventDTO } from '@/src/mappers/crm-email-sync.mapper'
import { CrmDemoMeetingRepository } from '@/src/repositories/crm-demo-meeting.repository'
import { CrmOpportunityRepository } from '@/src/repositories/crm-opportunity.repository'
import {
  type CreateCrmDemoMeetingDTO,
  DEMO_DEFAULT_DURATION_MINUTES,
  type ListCrmDemoMeetingsDTO,
  type UpdateCrmDemoMeetingDTO,
} from '@/src/schemas/crm-demo-meeting.schema'
import type { CrmCalendarEventDTO } from '@/types/crm-email-sync'
import { assertModuleMember } from './authz'
import { CrmLeadService } from './crm-lead.service'

export type DemoLeadSync = 'NOT_APPLICABLE' | 'SYNCED' | 'FAILED'

export interface ScheduledDemoMeeting {
  meeting: CrmCalendarEventDTO
  /**
   * Whether the funnel's `CrmLeadMeeting` was created (registering it also
   * moves the lead to "Demonstração agendada"). A failure, such as a lead
   * already closed, leaves the demo scheduled and says so instead of dropping it.
   */
  leadSync: DemoLeadSync
}

const addMinutes = (date: Date, minutes: number) =>
  new Date(date.getTime() + minutes * 60_000)

export const CrmDemoMeetingService = {
  async list(
    actorId: string,
    workspaceId: string,
    filters: ListCrmDemoMeetingsDTO,
  ): Promise<Result<CrmCalendarEventDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const events = await CrmDemoMeetingRepository.list(workspaceId, filters)
    if (!events.ok) return events
    return ok(events.value.map(toCrmCalendarEventDTO))
  },

  async schedule(
    actorId: string,
    workspaceId: string,
    opportunityId: string,
    dto: CreateCrmDemoMeetingDTO,
    now: Date = new Date(),
  ): Promise<Result<ScheduledDemoMeeting>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    if (dto.startsAt <= now) {
      return err(validationError('Agende a demonstração para o futuro'))
    }

    const opportunity = await CrmOpportunityRepository.findById(
      opportunityId,
      workspaceId,
    )
    if (!opportunity.ok) return opportunity
    const deal = opportunity.value

    const created = await CrmDemoMeetingRepository.create({
      workspaceId,
      createdById: actorId,
      ownerId: dto.ownerId ?? deal.ownerId ?? actorId,
      title: dto.title ?? `Demonstração: ${deal.name}`,
      description: dto.description,
      startsAt: dto.startsAt,
      endsAt:
        dto.endsAt ?? addMinutes(dto.startsAt, DEMO_DEFAULT_DURATION_MINUTES),
      attendees: dto.attendees,
      format: dto.format,
      location: dto.location,
      opportunityId,
      leadId: deal.leadId,
      personId: deal.pointOfContactId,
    })
    if (!created.ok) {
      auditMutation({
        entity: 'crm_calendar_event',
        action: 'create',
        actorId,
        outcome: 'failure',
        reason: created.error.code,
      })
      return created
    }

    let event = created.value
    let leadSync: DemoLeadSync = 'NOT_APPLICABLE'

    if (deal.leadId) {
      const registered = await CrmLeadService.registerMeeting(
        actorId,
        workspaceId,
        deal.leadId,
        {
          scheduledAt: dto.startsAt,
          format: dto.format,
          contactPersonId: deal.pointOfContactId ?? undefined,
          interestDetails: dto.interestDetails ?? `Demonstração: ${deal.name}`,
          identifiedNeed: dto.identifiedNeed ?? `Demonstração: ${deal.name}`,
        },
      )
      if (registered.ok) {
        leadSync = 'SYNCED'
        const linked = await CrmDemoMeetingRepository.update(event.id, {
          leadMeetingId: registered.value.meeting.id,
        })
        if (linked.ok) event = linked.value
      } else {
        leadSync = 'FAILED'
        logger.warn('crm.demo_meeting.lead_sync_failed', {
          component: 'CrmDemoMeetingService',
          eventId: event.id,
          leadId: deal.leadId,
          code: registered.error.code,
        })
      }
    }

    auditMutation({
      entity: 'crm_calendar_event',
      action: 'create',
      actorId,
      targetId: event.id,
      meta: { kind: 'DEMO', leadSync },
    })

    return ok({ meeting: toCrmCalendarEventDTO(event), leadSync })
  },

  /** Reschedule, cancel or mark done. Only a scheduled demo can change. */
  async update(
    actorId: string,
    workspaceId: string,
    eventId: string,
    dto: UpdateCrmDemoMeetingDTO,
    now: Date = new Date(),
  ): Promise<Result<CrmCalendarEventDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const existing = await CrmDemoMeetingRepository.findById(
      eventId,
      workspaceId,
    )
    if (!existing.ok) return existing
    const current = existing.value

    if (current.status !== 'SCHEDULED') {
      return err(
        conflict(
          current.status === 'CANCELED'
            ? 'Esta demonstração foi cancelada'
            : 'Esta demonstração já foi concluída',
        ),
      )
    }

    let updated: Awaited<ReturnType<typeof CrmDemoMeetingRepository.update>>

    if (dto.action === 'reschedule') {
      if (dto.startsAt <= now) {
        return err(validationError('Reagende a demonstração para o futuro'))
      }
      const duration = current.endsAt.getTime() - current.startsAt.getTime()
      const endsAt = dto.endsAt ?? new Date(dto.startsAt.getTime() + duration)
      updated = await CrmDemoMeetingRepository.update(eventId, {
        startsAt: dto.startsAt,
        endsAt,
      })
      if (updated.ok && current.leadMeetingId) {
        await CrmDemoMeetingRepository.moveLeadMeeting(
          current.leadMeetingId,
          dto.startsAt,
        )
      }
    } else if (dto.action === 'cancel') {
      updated = await CrmDemoMeetingRepository.update(eventId, {
        status: 'CANCELED',
        leadMeetingId: null,
      })
      if (updated.ok && current.leadMeetingId) {
        await CrmDemoMeetingRepository.removeLeadMeeting(current.leadMeetingId)
      }
    } else {
      updated = await CrmDemoMeetingRepository.update(eventId, {
        status: 'DONE',
      })
      if (updated.ok && current.leadId && current.leadMeetingId) {
        const completed = await CrmLeadService.completeMeeting(
          actorId,
          workspaceId,
          current.leadId,
          current.leadMeetingId,
          {},
        )
        if (!completed.ok) {
          logger.warn('crm.demo_meeting.lead_complete_failed', {
            component: 'CrmDemoMeetingService',
            eventId,
            leadId: current.leadId,
            code: completed.error.code,
          })
        }
      }
    }
    if (!updated.ok) return updated

    auditMutation({
      entity: 'crm_calendar_event',
      action: 'update',
      actorId,
      targetId: eventId,
      meta: { kind: 'DEMO', action: dto.action },
    })

    return ok(toCrmCalendarEventDTO(updated.value))
  },
}
