import { beforeEach, describe, expect, it, vi } from 'vitest'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/repositories/crm-activity.repository')
vi.mock('@/src/repositories/crm-lead.repository')

import { logger } from '@/lib/axiom/logger'
import { CrmActivityRepository } from '@/src/repositories/crm-activity.repository'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmTimelineService } from '../crm-timeline.service'

const activities = vi.mocked(CrmActivityRepository)
const leads = vi.mocked(CrmLeadRepository)

beforeEach(() => {
  vi.resetAllMocks()
  activities.record.mockResolvedValue(ok({} as never))
  leads.createContactAttempt.mockResolvedValue(ok({} as never))
})

describe('CrmTimelineService.record', () => {
  it('keeps a lead call as a phone contact attempt', async () => {
    await CrmTimelineService.record('ws1', 'u1', {
      kind: 'CALL',
      subject: { leadId: 'l1' },
      phone: '11988887777',
      conversationId: 'cv1',
    })
    expect(leads.createContactAttempt).toHaveBeenCalledWith(
      expect.objectContaining({
        leadId: 'l1',
        workspaceId: 'ws1',
        createdById: 'u1',
        contactedWith: '11988887777',
        channel: 'PHONE',
        outcome: 'ATTEMPTED',
      }),
    )
    expect(activities.record).not.toHaveBeenCalled()
  })

  it('keeps a lead chat as a WhatsApp contact attempt', async () => {
    await CrmTimelineService.record('ws1', 'u1', {
      kind: 'WHATSAPP',
      subject: { leadId: 'l1' },
      phone: '11988887777',
    })
    expect(leads.createContactAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ channel: 'WHATSAPP', note: undefined }),
    )
  })

  it.each([
    [{ personId: 'p1' }, 'person', 'p1'],
    [{ companyId: 'c1' }, 'company', 'c1'],
    [{ opportunityId: 'o1' }, 'opportunity', 'o1'],
  ] as const)(
    'links %j activities to the record',
    async (subject, entity, id) => {
      await CrmTimelineService.record('ws1', 'u1', {
        kind: 'WHATSAPP',
        subject,
        phone: '11988887777',
      })
      expect(activities.record).toHaveBeenCalledWith(
        expect.objectContaining({
          workspaceId: 'ws1',
          actorUserId: 'u1',
          action: 'WHATSAPP_STARTED',
          entity,
          entityId: id,
          ...subject,
        }),
      )
    },
  )

  it('names the call action', async () => {
    await CrmTimelineService.record('ws1', 'u1', {
      kind: 'CALL',
      subject: { personId: 'p1' },
      phone: '11988887777',
    })
    expect(activities.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CALL_STARTED' }),
    )
  })

  it('never throws when the timeline write fails', async () => {
    activities.record.mockResolvedValue(err(databaseError('x')))
    leads.createContactAttempt.mockResolvedValue(err(databaseError('x')))
    await expect(
      CrmTimelineService.record('ws1', 'u1', {
        kind: 'CALL',
        subject: { personId: 'p1' },
        phone: '1',
      }),
    ).resolves.toBeUndefined()
    await expect(
      CrmTimelineService.record('ws1', 'u1', {
        kind: 'CALL',
        subject: { leadId: 'l1' },
        phone: '1',
      }),
    ).resolves.toBeUndefined()
    expect(logger.warn).toHaveBeenCalledTimes(2)
  })
})
