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

vi.mock('@/src/services/crm-lead-contact-sync', () => ({
  syncLeadContacts: vi.fn(),
}))
vi.mock('@/src/services/crm-notifications')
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

describe('CrmLeadService funnel events', () => {
  it('fires SERVICE_STARTED with the attempt id on a contact attempt', async () => {
    mockMember()
    leadRepo.findById.mockResolvedValue(
      ok(createFakeCrmLead({ id: 'l1', stage: 'RECEIVED' })),
    )
    leadRepo.createContactAttempt.mockResolvedValue(
      ok(createFakeCrmLeadContactAttempt({ id: 'att1', leadId: 'l1' })),
    )
    leadRepo.update.mockResolvedValue(
      ok(createFakeCrmLead({ id: 'l1', stage: 'IN_CONTACT' })),
    )

    expectOk(
      await CrmLeadService.registerContactAttempt('u1', 'ws1', 'l1', {
        contactedWith: 'Maria',
        channel: 'PHONE',
        outcome: 'ATTEMPTED',
        occurredAt: new Date(),
      }),
    )

    expect(fire).toHaveBeenCalledWith(
      { workspaceId: 'ws1', leadId: 'l1' },
      'SERVICE_STARTED',
      'contact_attempt',
      'att1',
    )
  })

  it('fires COMMERCIAL_INTEREST when interest products are set', async () => {
    mockMember()
    leadRepo.findById.mockResolvedValue(ok(createFakeCrmLead({ id: 'l1' })))
    leadRepo.setInterestProducts.mockResolvedValue(ok(undefined as never))

    await CrmLeadService.setInterestProducts('u1', 'ws1', 'l1', ['prod1'])

    expect(fire).toHaveBeenCalledWith(
      { workspaceId: 'ws1', leadId: 'l1' },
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

  it('fires DEMO_SCHEDULED when a meeting is registered', async () => {
    mockMember()
    leadRepo.findById.mockResolvedValue(
      ok(createFakeCrmLead({ id: 'l1', stage: 'OPPORTUNITY' })),
    )
    leadRepo.createMeeting.mockResolvedValue(
      ok(createFakeCrmLeadMeeting({ id: 'm1', leadId: 'l1' })),
    )

    expectOk(
      await CrmLeadService.registerMeeting('u1', 'ws1', 'l1', {
        scheduledAt: new Date(),
        format: 'ONLINE',
        interestDetails: 'x',
        identifiedNeed: 'y',
      }),
    )

    expect(fire).toHaveBeenCalledWith(
      { workspaceId: 'ws1', leadId: 'l1' },
      'DEMO_SCHEDULED',
      'meeting',
      'm1',
    )
  })

  it('does not fire DEMO_SCHEDULED when the meeting is rejected', async () => {
    mockMember()
    leadRepo.findById.mockResolvedValue(
      ok(createFakeCrmLead({ id: 'l1', stage: 'QUALIFIED' })),
    )

    expectErr(
      await CrmLeadService.registerMeeting('u1', 'ws1', 'l1', {
        scheduledAt: new Date(),
        format: 'ONLINE',
        interestDetails: 'x',
        identifiedNeed: 'y',
      }),
      'CRM_LEAD_STAGE_TRANSITION_INVALID',
    )
    expect(fire).not.toHaveBeenCalled()
  })

  it('fires DEMO_DONE when a meeting is completed', async () => {
    mockMember()
    leadRepo.findById.mockResolvedValue(ok(createFakeCrmLead({ id: 'l1' })))
    const completedAt = new Date('2026-12-10T12:00:00Z')
    leadRepo.completeMeeting.mockResolvedValue(
      ok(createFakeCrmLeadMeeting({ id: 'm1', leadId: 'l1', completedAt })),
    )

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
    expect(fire).toHaveBeenCalledWith(
      { workspaceId: 'ws1', leadId: 'l1' },
      'DEMO_DONE',
      'meeting',
      'm1',
    )
  })

  it('fires PROPOSAL_AWAITING_APPROVAL when the proposal is created', async () => {
    mockMember()
    leadRepo.findById.mockResolvedValue(
      ok(createFakeCrmLead({ id: 'l1', stage: 'OPPORTUNITY' })),
    )
    leadRepo.listMeetings.mockResolvedValue(
      ok([createFakeCrmLeadMeeting({ leadId: 'l1' })]),
    )
    vi.mocked(DocumentCrmService.createProposal).mockResolvedValue(
      ok(createFakeCrmDocumentSummaryDTO({ id: 'doc1' })),
    )
    leadRepo.update.mockResolvedValue(
      ok(createFakeCrmLead({ id: 'l1', stage: 'PROPOSAL' })),
    )

    expectOk(
      await CrmLeadService.createProposal('u1', 'ws1', 'l1', {
        name: 'Proposta Acme',
      }),
    )

    expect(fire).toHaveBeenCalledWith(
      { workspaceId: 'ws1', leadId: 'l1' },
      'PROPOSAL_AWAITING_APPROVAL',
      'proposal_created',
      'doc1',
    )
  })

  it('fires SALE_LOST when the lead is closed as lost', async () => {
    mockMember()
    leadRepo.findById.mockResolvedValue(
      ok(createFakeCrmLead({ id: 'l1', stage: 'IN_CONTACT' })),
    )
    leadRepo.update.mockResolvedValue(
      ok(createFakeCrmLead({ id: 'l1', stage: 'CLOSED', closeResult: 'LOST' })),
    )

    expectOk(
      await CrmLeadService.closeLost('u1', 'ws1', 'l1', {
        lostReason: 'Sem resposta',
      }),
    )

    expect(fire).toHaveBeenCalledWith(
      { workspaceId: 'ws1', leadId: 'l1' },
      'SALE_LOST',
      'lead_closed',
      'l1',
    )
  })

  it('fires SALE_CONFIRMED when the lead is closed as won', async () => {
    mockMember()
    leadRepo.findById.mockResolvedValue(
      ok(createFakeCrmLead({ id: 'l1', stage: 'PROPOSAL' })),
    )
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
      ok(createFakeCrmLead({ id: 'l1', stage: 'CLOSED', closeResult: 'WON' })),
    )

    expectOk(
      await CrmLeadService.closeWon('u1', 'ws1', 'l1', {
        contractSignedAt: new Date(),
        billingType: 'MONTHLY',
        closedAmount: 1500,
        contractSignedConfirmed: true,
      }),
    )

    expect(fire).toHaveBeenCalledWith(
      { workspaceId: 'ws1', leadId: 'l1' },
      'SALE_CONFIRMED',
      'lead_closed',
      'l1',
    )
  })
})
