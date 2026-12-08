import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmCalendarEvent } from '@/src/__tests__/factories/crm-email-sync.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { badRequest } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/audit')
vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-demo-meeting.repository')
vi.mock('@/src/repositories/crm-opportunity.repository')
vi.mock('../crm-lead.service', () => ({
  CrmLeadService: { registerMeeting: vi.fn(), completeMeeting: vi.fn() },
}))

import { CrmDemoMeetingRepository } from '@/src/repositories/crm-demo-meeting.repository'
import { CrmOpportunityRepository } from '@/src/repositories/crm-opportunity.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { CrmDemoMeetingService } from '../crm-demo-meeting.service'
import { CrmLeadService } from '../crm-lead.service'

const repo = vi.mocked(CrmDemoMeetingRepository)
const oppRepo = vi.mocked(CrmOpportunityRepository)
const leadService = vi.mocked(CrmLeadService)

const NOW = new Date('2026-12-08T12:00:00.000Z')
const startsAt = new Date('2026-12-10T14:00:00.000Z')

function opportunity(overrides: Record<string, unknown> = {}) {
  return {
    id: 'o1',
    name: 'Contrato Acme',
    ownerId: 'u9',
    leadId: null,
    pointOfContactId: 'p1',
    ...overrides,
  } as never
}

function demo(overrides: Record<string, unknown> = {}) {
  return createFakeCrmCalendarEvent({
    id: 'e1',
    workspaceId: 'ws1',
    kind: 'DEMO',
    startsAt,
    endsAt: new Date(startsAt.getTime() + 45 * 60_000),
    ...overrides,
  })
}

const createDto = {
  startsAt,
  attendees: ['ana@acme.com'],
  format: 'ONLINE' as const,
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(MembershipRepository).findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role: 'MEMBER' })),
  )
  vi.spyOn(WorkspaceModuleAccessRepository, 'isEnabled').mockResolvedValue(
    ok(true),
  )
  oppRepo.findById.mockResolvedValue(ok(opportunity()))
  repo.create.mockImplementation(async (data) =>
    ok(demo({ ...data, id: 'e1' }) as never),
  )
  repo.update.mockImplementation(async (_id, data) =>
    ok(demo({ ...data }) as never),
  )
})

describe('CrmDemoMeetingService.schedule', () => {
  it('creates a DEMO event owned by the opportunity owner, 45 min long', async () => {
    const result = expectOk(
      await CrmDemoMeetingService.schedule('u1', 'ws1', 'o1', createDto, NOW),
    )

    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws1',
        opportunityId: 'o1',
        ownerId: 'u9',
        personId: 'p1',
        title: 'Demonstração: Contrato Acme',
        startsAt,
        endsAt: new Date('2026-12-10T14:45:00.000Z'),
        attendees: ['ana@acme.com'],
      }),
    )
    expect(result.leadSync).toBe('NOT_APPLICABLE')
    expect(leadService.registerMeeting).not.toHaveBeenCalled()
  })

  it('falls back to the actor when the opportunity has no owner', async () => {
    oppRepo.findById.mockResolvedValue(ok(opportunity({ ownerId: null })))
    await CrmDemoMeetingService.schedule('u1', 'ws1', 'o1', createDto, NOW)
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId: 'u1' }),
    )
  })

  it('refuses a start in the past', async () => {
    expectErr(
      await CrmDemoMeetingService.schedule(
        'u1',
        'ws1',
        'o1',
        { ...createDto, startsAt: new Date('2026-12-01T10:00:00.000Z') },
        NOW,
      ),
      'VALIDATION_ERROR',
    )
    expect(repo.create).not.toHaveBeenCalled()
  })

  it('forbids a viewer', async () => {
    vi.mocked(MembershipRepository).findByUserAndWorkspace.mockResolvedValue(
      ok(createFakeMembership({ role: 'VIEWER' })),
    )
    expectErr(
      await CrmDemoMeetingService.schedule('u1', 'ws1', 'o1', createDto, NOW),
      'FORBIDDEN',
    )
  })

  it('registers the lead meeting through CrmLeadService and links it', async () => {
    oppRepo.findById.mockResolvedValue(ok(opportunity({ leadId: 'l1' })))
    leadService.registerMeeting.mockResolvedValue(
      ok({ lead: {} as never, meeting: { id: 'm1' } as never }),
    )

    const result = expectOk(
      await CrmDemoMeetingService.schedule('u1', 'ws1', 'o1', createDto, NOW),
    )

    expect(leadService.registerMeeting).toHaveBeenCalledWith(
      'u1',
      'ws1',
      'l1',
      expect.objectContaining({
        scheduledAt: startsAt,
        format: 'ONLINE',
        contactPersonId: 'p1',
      }),
    )
    expect(repo.update).toHaveBeenCalledWith('e1', { leadMeetingId: 'm1' })
    expect(result.leadSync).toBe('SYNCED')
  })

  it('keeps the demo when the lead is already closed and the funnel refuses the meeting', async () => {
    oppRepo.findById.mockResolvedValue(ok(opportunity({ leadId: 'l1' })))
    leadService.registerMeeting.mockResolvedValue(err(badRequest('stage')))

    const result = expectOk(
      await CrmDemoMeetingService.schedule('u1', 'ws1', 'o1', createDto, NOW),
    )

    expect(result.leadSync).toBe('FAILED')
    expect(result.meeting.kind).toBe('DEMO')
    expect(repo.update).not.toHaveBeenCalled()
  })
})

describe('CrmDemoMeetingService.update', () => {
  it('reschedules keeping the duration and moves the lead meeting', async () => {
    repo.findById.mockResolvedValue(ok(demo({ leadMeetingId: 'm1' })))
    const next = new Date('2026-12-12T16:00:00.000Z')

    expectOk(
      await CrmDemoMeetingService.update(
        'u1',
        'ws1',
        'e1',
        { action: 'reschedule', startsAt: next },
        NOW,
      ),
    )

    expect(repo.update).toHaveBeenCalledWith('e1', {
      startsAt: next,
      endsAt: new Date('2026-12-12T16:45:00.000Z'),
    })
    expect(repo.moveLeadMeeting).toHaveBeenCalledWith('m1', next)
  })

  it('refuses to reschedule into the past', async () => {
    repo.findById.mockResolvedValue(ok(demo()))
    expectErr(
      await CrmDemoMeetingService.update(
        'u1',
        'ws1',
        'e1',
        { action: 'reschedule', startsAt: new Date('2026-12-01T10:00:00Z') },
        NOW,
      ),
      'VALIDATION_ERROR',
    )
    expect(repo.update).not.toHaveBeenCalled()
  })

  it('cancels and removes the lead meeting so it stops counting for the funnel', async () => {
    repo.findById.mockResolvedValue(ok(demo({ leadMeetingId: 'm1' })))

    expectOk(
      await CrmDemoMeetingService.update('u1', 'ws1', 'e1', {
        action: 'cancel',
      }),
    )

    expect(repo.update).toHaveBeenCalledWith('e1', {
      status: 'CANCELED',
      leadMeetingId: null,
    })
    expect(repo.removeLeadMeeting).toHaveBeenCalledWith('m1')
  })

  it('marks a demo as done', async () => {
    repo.findById.mockResolvedValue(ok(demo()))
    expectOk(
      await CrmDemoMeetingService.update('u1', 'ws1', 'e1', {
        action: 'complete',
      }),
    )
    expect(repo.update).toHaveBeenCalledWith('e1', { status: 'DONE' })
    expect(leadService.completeMeeting).not.toHaveBeenCalled()
  })

  it('completes the lead meeting so the lead reaches Demonstração realizada', async () => {
    repo.findById.mockResolvedValue(
      ok(demo({ leadId: 'l1', leadMeetingId: 'm1' })),
    )
    leadService.completeMeeting.mockResolvedValue(ok({ id: 'm1' } as never))

    expectOk(
      await CrmDemoMeetingService.update('u1', 'ws1', 'e1', {
        action: 'complete',
      }),
    )

    expect(leadService.completeMeeting).toHaveBeenCalledWith(
      'u1',
      'ws1',
      'l1',
      'm1',
      {},
    )
  })

  it('still marks the demo done when the lead meeting cannot be completed', async () => {
    repo.findById.mockResolvedValue(
      ok(demo({ leadId: 'l1', leadMeetingId: 'm1' })),
    )
    leadService.completeMeeting.mockResolvedValue(err(badRequest('closed')))

    expectOk(
      await CrmDemoMeetingService.update('u1', 'ws1', 'e1', {
        action: 'complete',
      }),
    )
    expect(repo.update).toHaveBeenCalledWith('e1', { status: 'DONE' })
  })

  it.each(['CANCELED', 'DONE'] as const)(
    'refuses to change a %s demo',
    async (status) => {
      repo.findById.mockResolvedValue(ok(demo({ status })))
      expectErr(
        await CrmDemoMeetingService.update('u1', 'ws1', 'e1', {
          action: 'complete',
        }),
        'CONFLICT',
      )
      expect(repo.update).not.toHaveBeenCalled()
    },
  )
})
