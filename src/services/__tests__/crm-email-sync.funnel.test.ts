import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeCrmCalendarEvent,
  createFakeCrmEmailMessage,
} from '@/src/__tests__/factories/crm-email-sync.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-email-sync.repository')
vi.mock('../crm-cadence-reply.service')
vi.mock('@/src/services/crm-lead-funnel-trigger', () => ({
  CrmLeadFunnelTrigger: { fire: vi.fn().mockResolvedValue(undefined) },
}))

import {
  CrmCalendarEventRepository,
  CrmEmailMessageRepository,
} from '@/src/repositories/crm-email-sync.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import {
  CrmCalendarEventService,
  CrmEmailMessageService,
} from '../crm-email-sync.service'
import { emitWorkflowTrigger } from '@/src/lib/crm-workflow/emit'
import { CrmLeadFunnelTrigger } from '../crm-lead-funnel-trigger'

const fire = vi.mocked(CrmLeadFunnelTrigger.fire)

const base = {
  accountId: 'a1',
  toEmails: ['sales@stratus.com'],
  fromEmail: 'jane@acme.com',
  sentAt: new Date('2026-12-10T12:00:00Z'),
  personId: 'p1',
  opportunityId: 'o1',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(MembershipRepository.findByUserAndWorkspace).mockResolvedValue(
    ok(createFakeMembership({ role: 'MEMBER' })),
  )
  vi.mocked(WorkspaceModuleAccessRepository.isEnabled).mockResolvedValue(
    ok(true),
  )
  fire.mockResolvedValue(undefined)
})

describe('CrmEmailMessageService.create() funnel events', () => {
  it('fires COMMERCIAL_INTEREST for an inbound reply asking for a price', async () => {
    vi.mocked(CrmEmailMessageRepository.create).mockResolvedValue(
      ok(createFakeCrmEmailMessage({ id: 'm1' })),
    )

    expectOk(
      await CrmEmailMessageService.create('u1', 'ws1', {
        ...base,
        direction: 'INBOUND',
        subject: 'Re: contato',
        snippet: 'Pode me mandar um orçamento?',
      }),
    )

    expect(fire).toHaveBeenCalledWith(
      {
        workspaceId: 'ws1',
        personId: 'p1',
        opportunityId: 'o1',
        email: 'jane@acme.com',
      },
      'COMMERCIAL_INTEREST',
      'email_reply',
      'm1',
    )
  })

  it('does not fire for an inbound reply without intent', async () => {
    vi.mocked(CrmEmailMessageRepository.create).mockResolvedValue(
      ok(createFakeCrmEmailMessage({ id: 'm2' })),
    )

    expectOk(
      await CrmEmailMessageService.create('u1', 'ws1', {
        ...base,
        direction: 'INBOUND',
        subject: 'Re: contato',
        snippet: 'Obrigado, retorno depois.',
      }),
    )

    expect(fire).not.toHaveBeenCalled()
  })

  it('fires SERVICE_STARTED for an outbound e-mail of the owner', async () => {
    vi.mocked(CrmEmailMessageRepository.create).mockResolvedValue(
      ok(createFakeCrmEmailMessage({ id: 'm3' })),
    )

    expectOk(
      await CrmEmailMessageService.create('u1', 'ws1', {
        ...base,
        direction: 'OUTBOUND',
        toEmails: ['jane@acme.com'],
        fromEmail: 'sales@stratus.com',
        subject: 'Nossa conversa',
      }),
    )

    expect(fire).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: 'ws1', email: 'jane@acme.com' }),
      'SERVICE_STARTED',
      'email_activity',
      'm3',
    )
  })
})

describe('CrmCalendarEventService.create() funnel events', () => {
  it('fires DEMO_SCHEDULED for an event titled as a demo', async () => {
    vi.mocked(CrmCalendarEventRepository.create).mockResolvedValue(
      ok(createFakeCrmCalendarEvent({ id: 'e1' })),
    )

    expectOk(
      await CrmCalendarEventService.create('u1', 'ws1', {
        title: 'Demo do produto',
        startsAt: new Date('2026-12-12T14:00:00Z'),
        endsAt: new Date('2026-12-12T15:00:00Z'),
        attendees: ['jane@acme.com'],
        personId: 'p1',
        opportunityId: 'o1',
      }),
    )

    expect(fire).toHaveBeenCalledWith(
      {
        workspaceId: 'ws1',
        personId: 'p1',
        opportunityId: 'o1',
        email: 'jane@acme.com',
      },
      'DEMO_SCHEDULED',
      'calendar_event',
      'e1',
    )
  })

  it('does not fire for an event that is not a demo', async () => {
    vi.mocked(CrmCalendarEventRepository.create).mockResolvedValue(
      ok(createFakeCrmCalendarEvent({ id: 'e2' })),
    )

    expectOk(
      await CrmCalendarEventService.create('u1', 'ws1', {
        title: 'Almoço',
        startsAt: new Date('2026-12-12T14:00:00Z'),
        endsAt: new Date('2026-12-12T15:00:00Z'),
        attendees: [],
      }),
    )

    expect(fire).not.toHaveBeenCalled()
  })
})

describe('CrmEmailMessageService.create() automation trigger', () => {
  it('emits message-replied for an inbound e-mail only', async () => {
    vi.mocked(CrmEmailMessageRepository.create).mockResolvedValue(
      ok(createFakeCrmEmailMessage({ id: 'm9' })),
    )

    expectOk(
      await CrmEmailMessageService.create('u1', 'ws1', {
        ...base,
        direction: 'INBOUND',
        subject: 'Re: contato',
      }),
    )
    expect(emitWorkflowTrigger).toHaveBeenCalledWith(
      'message-replied',
      expect.objectContaining({
        refId: 'email:m9',
        personId: 'p1',
        channel: 'EMAIL',
        email: 'jane@acme.com',
      }),
    )

    vi.mocked(emitWorkflowTrigger).mockClear()
    expectOk(
      await CrmEmailMessageService.create('u1', 'ws1', {
        ...base,
        direction: 'OUTBOUND',
        subject: 'Oi',
      }),
    )
    expect(emitWorkflowTrigger).not.toHaveBeenCalled()
  })
})
