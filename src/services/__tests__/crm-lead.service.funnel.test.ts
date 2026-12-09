import type { CrmLeadStage } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeCrmLead,
  createFakeCrmLeadContactAttempt,
  createFakeCrmLeadMeeting,
  createFakeCrmLeadProposalPresentation,
} from '@/src/__tests__/factories/crm-lead.factory'
import { createFakeCrmSettings } from '@/src/__tests__/factories/crm-settings.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-activity.repository')
vi.mock('@/src/services/crm-lead-contact-sync', () => ({
  syncLeadContacts: vi.fn(),
}))
vi.mock('@/src/services/crm-notifications')
vi.mock('@/src/services/crm-lead-customer-hook', () => ({
  ensureCustomerForWonLead: vi.fn(),
}))
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-lead.repository')
vi.mock('@/src/repositories/crm-lead-scoring-rule.repository')
vi.mock('@/src/repositories/crm-lead-routing-rule.repository')
vi.mock('@/src/repositories/crm-person.repository')
vi.mock('@/src/repositories/crm-proposal.repository')
vi.mock('@/src/repositories/crm-settings.repository')
vi.mock('@/src/services/crm-workflow-dispatcher')
vi.mock('@/src/services/crm-lead-funnel-trigger', () => ({
  CrmLeadFunnelTrigger: { fire: vi.fn().mockResolvedValue(undefined) },
}))
vi.mock('@/src/services/document-crm.service', () => ({
  DocumentCrmService: {
    createProposal: vi.fn(),
    latestProposalForLead: vi.fn(),
    findInWorkspace: vi.fn(),
  },
}))
vi.mock('@/src/services/document-legacy-import.service', () => ({
  DocumentLegacyImportService: { importProposal: vi.fn() },
}))

import { createFakeCrmPerson } from '@/src/__tests__/factories/crm-person.factory'
import { createFakeCrmDocumentSummaryDTO } from '@/src/__tests__/factories/document-migration.factory'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmPersonRepository } from '@/src/repositories/crm-person.repository'
import { CrmSettingsRepository } from '@/src/repositories/crm-settings.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { CrmLeadService } from '../crm-lead.service'
import { ensureCustomerForWonLead } from '../crm-lead-customer-hook'
import { CrmLeadFunnelTrigger } from '../crm-lead-funnel-trigger'
import { DocumentCrmService } from '../document-crm.service'

const leadRepo = vi.mocked(CrmLeadRepository)
const fire = vi.mocked(CrmLeadFunnelTrigger.fire)

function mockMember() {
  vi.mocked(MembershipRepository.findByUserAndWorkspace).mockResolvedValue(
    ok(createFakeMembership({ role: 'MEMBER' })),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(DocumentCrmService.latestProposalForLead).mockResolvedValue(
    ok(null),
  )
  vi.mocked(CrmSettingsRepository.findByWorkspace).mockResolvedValue(
    ok(createFakeCrmSettings()),
  )
  fire.mockResolvedValue(undefined)
})

const WORKSPACE_LEAD = { workspaceId: 'ws1', leadId: 'l1' }

const meetingDto = {
  scheduledAt: new Date('2026-12-10T14:00:00Z'),
  format: 'ONLINE' as const,
  interestDetails: 'x',
  identifiedNeed: 'y',
}

function givenLead(stage: CrmLeadStage) {
  mockMember()
  leadRepo.findById.mockResolvedValue(
    ok(createFakeCrmLead({ id: 'l1', stage })),
  )
  leadRepo.update.mockImplementation(async (_id, data) =>
    ok(createFakeCrmLead({ id: 'l1', stage: data.stage ?? stage })),
  )
}

describe('CrmLeadService funnel events: one stage event per real-world event', () => {
  it('moves the lead to IN_SERVICE itself on a contact attempt, without triggering the automation', async () => {
    givenLead('RECEIVED')
    leadRepo.createContactAttempt.mockResolvedValue(
      ok(createFakeCrmLeadContactAttempt({ id: 'att1', leadId: 'l1' })),
    )

    expectOk(
      await CrmLeadService.registerContactAttempt('u1', 'ws1', 'l1', {
        contactedWith: 'Maria',
        channel: 'PHONE',
        outcome: 'ATTEMPTED',
        occurredAt: new Date(),
      }),
    )

    expect(leadRepo.update).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({ stage: 'IN_SERVICE' }),
      expect.objectContaining({ mode: 'MANUAL', source: 'contact-attempt' }),
    )
    expect(fire).not.toHaveBeenCalled()
  })

  it('fires COMMERCIAL_INTEREST when interest products are set', async () => {
    mockMember()
    leadRepo.findById.mockResolvedValue(ok(createFakeCrmLead({ id: 'l1' })))
    leadRepo.setInterestProducts.mockResolvedValue(ok(undefined as never))

    await CrmLeadService.setInterestProducts('u1', 'ws1', 'l1', ['prod1'])

    expect(fire).toHaveBeenCalledWith(
      WORKSPACE_LEAD,
      'COMMERCIAL_INTEREST',
      'interest_products',
      'l1',
    )
  })

  it('does not fire COMMERCIAL_INTEREST when the products are cleared', async () => {
    mockMember()
    leadRepo.findById.mockResolvedValue(ok(createFakeCrmLead({ id: 'l1' })))
    leadRepo.setInterestProducts.mockResolvedValue(ok(undefined as never))

    await CrmLeadService.setInterestProducts('u1', 'ws1', 'l1', [])

    expect(fire).not.toHaveBeenCalled()
  })

  describe('registerMeeting()', () => {
    it.each(['RECEIVED', 'QUALIFIED', 'IN_SERVICE'] as const)(
      'moves a %s lead to DEMO_SCHEDULED through one manual stage event',
      async (stage) => {
        givenLead(stage)
        leadRepo.createMeeting.mockResolvedValue(
          ok(createFakeCrmLeadMeeting({ id: 'm1', leadId: 'l1' })),
        )

        const result = expectOk(
          await CrmLeadService.registerMeeting('u1', 'ws1', 'l1', meetingDto),
        )

        expect(result.lead.stage).toBe('DEMO_SCHEDULED')
        expect(leadRepo.update).toHaveBeenCalledTimes(1)
        expect(leadRepo.update).toHaveBeenCalledWith(
          'l1',
          expect.objectContaining({ stage: 'DEMO_SCHEDULED' }),
          expect.objectContaining({ mode: 'MANUAL', source: 'meeting' }),
        )
        expect(fire).not.toHaveBeenCalled()
      },
    )

    it.each([
      'DEMO_SCHEDULED',
      'DEMO_DONE',
      'PROPOSAL_SENT',
      'NEGOTIATION',
    ] as const)(
      'accepts the meeting of a %s lead and keeps its stage',
      async (stage) => {
        givenLead(stage)
        leadRepo.createMeeting.mockResolvedValue(
          ok(createFakeCrmLeadMeeting({ id: 'm1', leadId: 'l1' })),
        )

        const result = expectOk(
          await CrmLeadService.registerMeeting('u1', 'ws1', 'l1', meetingDto),
        )

        expect(result.meeting.id).toBe('m1')
        expect(result.lead.stage).toBe(stage)
        expect(leadRepo.update).not.toHaveBeenCalled()
        expect(fire).not.toHaveBeenCalled()
      },
    )

    it.each(['WON', 'LOST'] as const)(
      'refuses the meeting of a %s lead',
      async (stage) => {
        givenLead(stage)
        expectErr(
          await CrmLeadService.registerMeeting('u1', 'ws1', 'l1', meetingDto),
          'CRM_LEAD_ALREADY_CLOSED',
        )
        expect(leadRepo.createMeeting).not.toHaveBeenCalled()
      },
    )
  })

  describe('completeMeeting()', () => {
    const completedAt = new Date('2026-12-10T12:00:00Z')

    beforeEach(() => {
      leadRepo.completeMeeting.mockResolvedValue(
        ok(createFakeCrmLeadMeeting({ id: 'm1', leadId: 'l1', completedAt })),
      )
    })

    it.each(['QUALIFIED', 'IN_SERVICE', 'DEMO_SCHEDULED'] as const)(
      'moves a %s lead to DEMO_DONE through one manual stage event',
      async (stage) => {
        givenLead(stage)

        const dto = expectOk(
          await CrmLeadService.completeMeeting('u1', 'ws1', 'l1', 'm1', {
            completedAt,
          }),
        )

        expect(dto.completedAt).toBe(completedAt.toISOString())
        expect(leadRepo.completeMeeting).toHaveBeenCalledWith(
          'm1',
          'l1',
          completedAt,
        )
        expect(leadRepo.update).toHaveBeenCalledTimes(1)
        expect(leadRepo.update).toHaveBeenCalledWith(
          'l1',
          expect.objectContaining({ stage: 'DEMO_DONE' }),
          expect.objectContaining({
            mode: 'MANUAL',
            source: 'meeting-completed',
          }),
        )
        expect(fire).not.toHaveBeenCalled()
      },
    )

    it.each(['DEMO_DONE', 'PROPOSAL_SENT', 'WON', 'LOST'] as const)(
      'never moves a %s lead backwards',
      async (stage) => {
        givenLead(stage)

        expectOk(
          await CrmLeadService.completeMeeting('u1', 'ws1', 'l1', 'm1', {
            completedAt,
          }),
        )

        expect(leadRepo.update).not.toHaveBeenCalled()
        expect(fire).not.toHaveBeenCalled()
      },
    )
  })

  it('moves the lead to PROPOSAL_SENT on a new proposal without triggering the awaiting-approval automation', async () => {
    givenLead('DEMO_DONE')
    leadRepo.listMeetings.mockResolvedValue(
      ok([createFakeCrmLeadMeeting({ leadId: 'l1' })]),
    )
    vi.mocked(DocumentCrmService.createProposal).mockResolvedValue(
      ok(createFakeCrmDocumentSummaryDTO({ id: 'doc1' })),
    )

    const result = expectOk(
      await CrmLeadService.createProposal('u1', 'ws1', 'l1', {
        name: 'Proposta Acme',
      }),
    )

    expect(result.lead.stage).toBe('PROPOSAL_SENT')
    expect(fire).not.toHaveBeenCalled()
  })

  it('closes as lost without triggering SALE_LOST, which would find the lead already closed', async () => {
    givenLead('IN_SERVICE')
    leadRepo.update.mockResolvedValue(
      ok(createFakeCrmLead({ id: 'l1', stage: 'LOST', closeResult: 'LOST' })),
    )

    expectOk(
      await CrmLeadService.closeLost('u1', 'ws1', 'l1', {
        lossReason: 'NO_RESPONSE',
      }),
    )

    expect(fire).not.toHaveBeenCalled()
  })

  it('closes as won without triggering SALE_CONFIRMED and registers the customer', async () => {
    givenLead('PROPOSAL_SENT')
    leadRepo.listProposalPresentations.mockResolvedValue(
      ok([createFakeCrmLeadProposalPresentation({ leadId: 'l1' })]),
    )
    vi.mocked(CrmPersonRepository.findFirstByContacts).mockResolvedValue(
      ok(null),
    )
    vi.mocked(CrmPersonRepository.create).mockResolvedValue(
      ok(createFakeCrmPerson({ id: 'p1' })),
    )
    leadRepo.update.mockResolvedValue(
      ok(createFakeCrmLead({ id: 'l1', stage: 'WON', closeResult: 'WON' })),
    )

    expectOk(
      await CrmLeadService.closeWon('u1', 'ws1', 'l1', {
        contractSignedAt: new Date(),
        billingType: 'MONTHLY',
        closedAmount: 1500,
        contractSignedConfirmed: true,
      }),
    )

    expect(fire).not.toHaveBeenCalled()
    expect(ensureCustomerForWonLead).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      leadId: 'l1',
      actorId: 'u1',
    })
  })
})
