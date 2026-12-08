import { ok, type Result } from '@/src/lib/result'
import { CrmDemoMeetingRepository } from '@/src/repositories/crm-demo-meeting.repository'
import { notifyCrmMeetingReminder } from './crm-notifications'

/** Demos starting within this window get the "começa em breve" reminder. */
export const CRM_MEETING_REMINDER_WINDOW_MS = 60 * 60 * 1000

/** Rows per tick — the next tick (15 min) picks up whatever is left. */
const BATCH_LIMIT = 500

export interface CrmMeetingReminderTickResult {
  candidates: number
  notified: number
}

export const CrmMeetingReminderService = {
  /**
   * Reminder tick, same pattern as the task reminders: every scheduled demo
   * starting in the next hour notifies its owner (and the creator when they
   * differ) once, through the notification dedupe key. The key carries the
   * start time, so a rescheduled demo is reminded again for the new slot.
   */
  async runTick(
    now: Date = new Date(),
  ): Promise<Result<CrmMeetingReminderTickResult>> {
    const events = await CrmDemoMeetingRepository.listDueForReminder(
      now,
      new Date(now.getTime() + CRM_MEETING_REMINDER_WINDOW_MS),
      BATCH_LIMIT,
    )
    if (!events.ok) return events

    let notified = 0
    for (const event of events.value) {
      notified += await notifyCrmMeetingReminder({
        workspaceId: event.workspaceId,
        meeting: {
          id: event.id,
          title: event.title,
          startsAt: event.startsAt,
          opportunityId: event.opportunityId,
        },
        recipients: [event.ownerId ?? event.createdById, event.createdById],
      })
    }

    return ok({ candidates: events.value.length, notified })
  },
}
