import type {
  CrmCalendarEvent,
  CrmCalendarEventStatus,
  CrmLeadMeetingFormat,
} from '@prisma/client'
import { notFound } from '@/src/errors'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

export const CrmDemoMeetingRepository = {
  async list(
    workspaceId: string,
    filters: {
      opportunityId?: string
      leadId?: string
      status?: CrmCalendarEventStatus
    } = {},
  ): Promise<Result<CrmCalendarEvent[]>> {
    try {
      const events = await prisma.crmCalendarEvent.findMany({
        where: { workspaceId, kind: 'DEMO', ...filters },
        orderBy: { startsAt: 'asc' },
      })
      return ok(events)
    } catch (error) {
      return err(dbError('Failed to list CRM demo meetings', error))
    }
  },

  async findById(
    id: string,
    workspaceId: string,
  ): Promise<Result<CrmCalendarEvent>> {
    try {
      const event = await prisma.crmCalendarEvent.findFirst({
        where: { id, workspaceId, kind: 'DEMO' },
      })
      if (!event) return err(notFound('CrmDemoMeeting'))
      return ok(event)
    } catch (error) {
      return err(dbError('Failed to find CRM demo meeting', error))
    }
  },

  async create(data: {
    workspaceId: string
    createdById: string
    ownerId: string
    title: string
    description?: string
    startsAt: Date
    endsAt: Date
    attendees: string[]
    format: CrmLeadMeetingFormat
    location?: string
    opportunityId: string
    leadId?: string | null
    personId?: string | null
  }): Promise<Result<CrmCalendarEvent>> {
    try {
      const event = await prisma.crmCalendarEvent.create({
        data: { ...data, kind: 'DEMO' },
      })
      return ok(event)
    } catch (error) {
      return err(dbError('Failed to create CRM demo meeting', error))
    }
  },

  async update(
    id: string,
    data: {
      startsAt?: Date
      endsAt?: Date
      status?: CrmCalendarEventStatus
      leadMeetingId?: string | null
    },
  ): Promise<Result<CrmCalendarEvent>> {
    try {
      const event = await prisma.crmCalendarEvent.update({
        where: { id },
        data,
      })
      return ok(event)
    } catch (error) {
      return err(dbError('Failed to update CRM demo meeting', error))
    }
  },

  /** Keeps the funnel's meeting record on the same date as the demo. */
  async moveLeadMeeting(
    leadMeetingId: string,
    scheduledAt: Date,
  ): Promise<Result<void>> {
    try {
      await prisma.crmLeadMeeting.updateMany({
        where: { id: leadMeetingId },
        data: { scheduledAt },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to move the lead meeting', error))
    }
  },

  /** A canceled demo no longer counts as a meeting for the funnel gate. */
  async removeLeadMeeting(leadMeetingId: string): Promise<Result<void>> {
    try {
      await prisma.crmLeadMeeting.deleteMany({ where: { id: leadMeetingId } })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to remove the lead meeting', error))
    }
  },

  /**
   * Scheduled demos starting in `[from, to]`, in active workspaces with the
   * CRM module enabled (reminder tick).
   */
  async listDueForReminder(
    from: Date,
    to: Date,
    limit: number,
  ): Promise<Result<CrmCalendarEvent[]>> {
    try {
      const events = await prisma.crmCalendarEvent.findMany({
        where: {
          kind: 'DEMO',
          status: 'SCHEDULED',
          startsAt: { gte: from, lte: to },
          workspace: {
            status: 'ACTIVE',
            moduleAccess: { some: { module: 'CRM', enabled: true } },
          },
        },
        orderBy: { startsAt: 'asc' },
        take: limit,
      })
      return ok(events)
    } catch (error) {
      return err(dbError('Failed to list demos due for reminder', error))
    }
  },
}
