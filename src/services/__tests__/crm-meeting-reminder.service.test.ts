import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmCalendarEvent } from '@/src/__tests__/factories/crm-email-sync.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-demo-meeting.repository')
vi.mock('../crm-notifications', () => ({ notifyCrmMeetingReminder: vi.fn() }))

import { CrmDemoMeetingRepository } from '@/src/repositories/crm-demo-meeting.repository'
import {
  CRM_MEETING_REMINDER_WINDOW_MS,
  CrmMeetingReminderService,
} from '../crm-meeting-reminder.service'
import { notifyCrmMeetingReminder } from '../crm-notifications'

const repo = vi.mocked(CrmDemoMeetingRepository)
const notify = vi.mocked(notifyCrmMeetingReminder)

const NOW = new Date('2026-12-10T13:30:00.000Z')

beforeEach(() => {
  vi.clearAllMocks()
  notify.mockResolvedValue(1)
})

describe('CrmMeetingReminderService.runTick', () => {
  it('queries the [now, now + 1h] window', async () => {
    repo.listDueForReminder.mockResolvedValue(ok([]))

    expectOk(await CrmMeetingReminderService.runTick(NOW))

    expect(repo.listDueForReminder).toHaveBeenCalledWith(
      NOW,
      new Date(NOW.getTime() + CRM_MEETING_REMINDER_WINDOW_MS),
      500,
    )
  })

  it('notifies the owner and the creator of each demo and tallies it', async () => {
    const startsAt = new Date('2026-12-10T14:00:00.000Z')
    repo.listDueForReminder.mockResolvedValue(
      ok([
        createFakeCrmCalendarEvent({
          id: 'e1',
          workspaceId: 'ws1',
          title: 'Demonstração: Acme',
          startsAt,
          ownerId: 'u2',
          createdById: 'u1',
          opportunityId: 'o1',
          kind: 'DEMO',
        }),
      ]),
    )

    const result = expectOk(await CrmMeetingReminderService.runTick(NOW))

    expect(result).toEqual({ candidates: 1, notified: 1 })
    expect(notify).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      meeting: {
        id: 'e1',
        title: 'Demonstração: Acme',
        startsAt,
        opportunityId: 'o1',
      },
      recipients: ['u2', 'u1'],
    })
  })

  it('falls back to the creator when the demo has no owner', async () => {
    repo.listDueForReminder.mockResolvedValue(
      ok([createFakeCrmCalendarEvent({ ownerId: null, createdById: 'u1' })]),
    )
    await CrmMeetingReminderService.runTick(NOW)
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ recipients: ['u1', 'u1'] }),
    )
  })

  it('propagates a listing failure', async () => {
    repo.listDueForReminder.mockResolvedValue(err(databaseError()))
    expectErr(await CrmMeetingReminderService.runTick(NOW), 'DATABASE_ERROR')
    expect(notify).not.toHaveBeenCalled()
  })
})
