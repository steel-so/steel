import type { Job } from 'bullmq'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loggerMock: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  runTick: vi.fn(),
  meetingTick: vi.fn(),
}))

vi.mock('@/lib/axiom/logger', () => ({ logger: mocks.loggerMock }))
vi.mock('@/src/services/crm-task-reminder.service', () => ({
  CrmTaskReminderService: { runTick: mocks.runTick },
}))

vi.mock('@/src/services/crm-meeting-reminder.service', () => ({
  CrmMeetingReminderService: { runTick: mocks.meetingTick },
}))

import { CrmTaskRemindersJob, QueueName } from '@/src/lib/queue/jobs'
import { processCrmTaskReminders } from '@/src/lib/queue/processors/crm-task-reminders'

function job(name: string, id: string | null = 'job-1'): Job {
  return { id: id ?? undefined, name, data: {} } as unknown as Job
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.meetingTick.mockResolvedValue({
    ok: true,
    value: { candidates: 0, notified: 0 },
  })
})

describe('processCrmTaskReminders', () => {
  it('should register its own queue name', () => {
    expect(QueueName.CrmTaskReminders).toBe('crm-task-reminders')
  })

  it('should run the tick and log the tallies', async () => {
    const tally = { candidates: 2, dueSoon: 1, overdue: 1, notified: 2 }
    mocks.runTick.mockResolvedValue({ ok: true, value: tally })

    expect(
      await processCrmTaskReminders(job(CrmTaskRemindersJob.RunTick)),
    ).toEqual(tally)
    expect(mocks.loggerMock.info).toHaveBeenCalledWith(
      'queue.crm_task_reminders.tick_completed',
      expect.objectContaining({ jobId: 'job-1', notified: 2 }),
    )
  })

  it('should also run the demo reminder tick and log its tally', async () => {
    mocks.runTick.mockResolvedValue({
      ok: true,
      value: { candidates: 0, dueSoon: 0, overdue: 0, notified: 0 },
    })
    mocks.meetingTick.mockResolvedValue({
      ok: true,
      value: { candidates: 1, notified: 1 },
    })

    await processCrmTaskReminders(job(CrmTaskRemindersJob.RunTick))

    expect(mocks.meetingTick).toHaveBeenCalledTimes(1)
    expect(mocks.loggerMock.info).toHaveBeenCalledWith(
      'queue.crm_task_reminders.tick_completed',
      expect.objectContaining({ meetings: { candidates: 1, notified: 1 } }),
    )
  })

  it('should not fail the job when only the demo reminders fail', async () => {
    mocks.runTick.mockResolvedValue({
      ok: true,
      value: { candidates: 0, dueSoon: 0, overdue: 0, notified: 0 },
    })
    mocks.meetingTick.mockResolvedValue({
      ok: false,
      error: { code: 'DATABASE_ERROR', message: 'down' },
    })

    await expect(
      processCrmTaskReminders(job(CrmTaskRemindersJob.RunTick)),
    ).resolves.toBeTruthy()
    expect(mocks.loggerMock.error).toHaveBeenCalledWith(
      'queue.crm_task_reminders.meeting_tick_failed',
      expect.objectContaining({ code: 'DATABASE_ERROR' }),
    )
  })

  it('should throw so BullMQ retries when the listing fails', async () => {
    mocks.runTick.mockResolvedValue({
      ok: false,
      error: { code: 'DATABASE_ERROR', message: 'down' },
    })

    await expect(
      processCrmTaskReminders(job(CrmTaskRemindersJob.RunTick)),
    ).rejects.toThrow('Failed to run CRM task reminders: DATABASE_ERROR (down)')
  })

  it('should reject an unknown job name', async () => {
    await expect(processCrmTaskReminders(job('nope', null))).rejects.toThrow(
      'Unknown crm-task-reminders job: nope (id=unknown)',
    )
  })
})
