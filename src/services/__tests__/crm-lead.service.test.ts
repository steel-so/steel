import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeCrmLead,
  createFakeCrmLeadContactAttempt,
  createFakeCrmLeadMeeting,
  createFakeCrmLeadProposalPresentation,
  createFakeCrmLeadQualification,
  createFakeCrmLeadReopening,
  createFakeLostCrmLead,
} from '@/src/__tests__/factories/crm-lead.factory'
import { createFakeCrmSettings } from '@/src/__tests__/factories/crm-settings.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { documentTemplateNotFound } from '@/src/errors/app-error'
import { err, ok } from '@/src/lib/result'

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
vi.mock('@/src/repositories/crm-lead-signal.repository')
vi.mock('@/src/repositories/crm-person.repository')
vi.mock('@/src/repositories/crm-proposal.repository')
vi.mock('@/src/repositories/crm-settings.repository')
vi.mock('@/src/services/crm-workflow-dispatcher')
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
import { createFakeCrmProposal } from '@/src/__tests__/factories/crm-proposal.factory'
import {
  createFakeCrmDocumentSummaryDTO,
  createFakeDocument,
} from '@/src/__tests__/factories/document-migration.factory'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadRoutingRuleRepository } from '@/src/repositories/crm-lead-routing-rule.repository'
import { CrmLeadScoringRuleRepository } from '@/src/repositories/crm-lead-scoring-rule.repository'
import { CrmLeadSignalRepository } from '@/src/repositories/crm-lead-signal.repository'
import { CrmPersonRepository } from '@/src/repositories/crm-person.repository'
import { CrmProposalRepository } from '@/src/repositories/crm-proposal.repository'
import { CrmSettingsRepository } from '@/src/repositories/crm-settings.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { notifyCrmLeadCreated } from '@/src/services/crm-notifications'
import { CrmLeadService } from '../crm-lead.service'
import { ensureCustomerForWonLead } from '../crm-lead-customer-hook'
import { dispatchCrmWorkflowRecordEvent } from '../crm-workflow-dispatcher'
import { DocumentCrmService } from '../document-crm.service'

const mockedMembershipRepo = vi.mocked(MembershipRepository)
const mockedLeadRepo = vi.mocked(CrmLeadRepository)
const mockedScoringRepo = vi.mocked(CrmLeadScoringRuleRepository)
const mockedRoutingRepo = vi.mocked(CrmLeadRoutingRuleRepository)
const mockedSignalRepo = vi.mocked(CrmLeadSignalRepository)
const mockedPersonRepo = vi.mocked(CrmPersonRepository)
const mockedProposalRepo = vi.mocked(CrmProposalRepository)
const mockedDispatch = vi.mocked(dispatchCrmWorkflowRecordEvent)
const mockedSettingsRepo = vi.mocked(CrmSettingsRepository)
const mockedDocuments = vi.mocked(DocumentCrmService)

beforeEach(() => {
  mockedDocuments.latestProposalForLead.mockResolvedValue(ok(null))
  // Sem configurações salvas -> valores padrão (reabre em RECEIVED, 15 dias).
  mockedSettingsRepo.findByWorkspace.mockResolvedValue(ok(null))
})

function mockNoRules() {
  mockedScoringRepo.listActiveByWorkspace.mockResolvedValue(ok([]))
  mockedRoutingRepo.listActiveByWorkspace.mockResolvedValue(ok([]))
}

const wonDto = {
  contractSignedAt: new Date(),
  billingType: 'MONTHLY' as const,
  closedAmount: 1500,
  contractSignedConfirmed: true as const,
}

function mockMember() {
  mockedMembershipRepo.findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role: 'MEMBER' })),
  )
}

describe('CrmLeadService', () => {
  describe('list() — drill-down filters', () => {
    it('passes the stage, the owner and the Sao Paulo day bounds to the repository', async () => {
      mockMember()
      mockedLeadRepo.listByWorkspace.mockResolvedValue(ok([]))

      expectOk(
        await CrmLeadService.list('u1', 'ws1', {
          stage: 'PROPOSAL_SENT',
          ownerId: 'u2',
          from: '2026-12-01',
          to: '2026-12-31',
        }),
      )

      expect(mockedLeadRepo.listByWorkspace).toHaveBeenCalledWith('ws1', {
        stage: 'PROPOSAL_SENT',
        ownerId: 'u2',
        createdAt: {
          gte: new Date('2026-12-01T03:00:00.000Z'),
          lte: new Date('2027-01-01T02:59:59.999Z'),
        },
      })
    })

    it('sends no creation window when no day is given', async () => {
      mockMember()
      mockedLeadRepo.listByWorkspace.mockResolvedValue(ok([]))

      expectOk(await CrmLeadService.list('u1', 'ws1', {}))

      expect(mockedLeadRepo.listByWorkspace).toHaveBeenCalledWith('ws1', {
        stage: undefined,
        ownerId: undefined,
        createdAt: {},
      })
    })

    it('rejects an owner that is not a member of the workspace', async () => {
      mockedMembershipRepo.findByUserAndWorkspace
        .mockResolvedValueOnce(ok(createFakeMembership({ role: 'MEMBER' })))
        .mockResolvedValueOnce(ok(null))

      const error = expectErr(
        await CrmLeadService.list('u1', 'ws1', { ownerId: 'stranger' }),
      )

      expect(error.code).toBe('VALIDATION_ERROR')
      expect(mockedLeadRepo.listByWorkspace).not.toHaveBeenCalled()
    })
  })

  describe('update() — manual classification', () => {
    function arrange(overrides?: Parameters<typeof createFakeCrmLead>[0]) {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', ...overrides })),
      )
      mockedLeadRepo.update.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1' })),
      )
      mockedScoringRepo.listActiveByWorkspace.mockResolvedValue(ok([]))
    }

    it('locks a hand-edited score and temperature against automation', async () => {
      arrange()
      expectOk(
        await CrmLeadService.update('u1', 'ws1', 'l1', {
          score: 80,
          temperature: 'HOT',
        }),
      )
      expect(mockedLeadRepo.update).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({
          manualScore: 80,
          scoreManual: true,
          temperature: 'HOT',
          temperatureManual: true,
        }),
      )
    })

    it('keeps a manual score when a score-relevant field changes', async () => {
      arrange({ scoreManual: true, score: 50 })
      expectOk(
        await CrmLeadService.update('u1', 'ws1', 'l1', { company: 'Acme' }),
      )
      expect(mockedScoringRepo.listActiveByWorkspace).not.toHaveBeenCalled()
      expect(mockedLeadRepo.update).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({ score: undefined, manualScore: undefined }),
      )
    })

    it('recomputes from the rules when the score goes back to automatic', async () => {
      arrange({ scoreManual: true, score: 50 })
      expectOk(
        await CrmLeadService.update('u1', 'ws1', 'l1', { scoreAuto: true }),
      )
      expect(mockedLeadRepo.update).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({ score: 0, scoreManual: false }),
      )
    })

    it('takes the temperature from the signals when it goes back to automatic', async () => {
      arrange({ temperature: 'HOT', temperatureManual: true })
      mockedSignalRepo.automaticTemperature.mockResolvedValue(ok('QUALIFIED'))
      expectOk(
        await CrmLeadService.update('u1', 'ws1', 'l1', {
          temperatureAuto: true,
        }),
      )
      expect(mockedLeadRepo.update).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({
          temperature: 'QUALIFIED',
          temperatureManual: false,
        }),
      )
    })
  })

  describe('create()', () => {
    it('should compute score and owner from active rules', async () => {
      mockMember()
      mockedLeadRepo.findOpenByContacts.mockResolvedValue(ok(null))
      mockedScoringRepo.listActiveByWorkspace.mockResolvedValue(
        ok([
          {
            id: 'r1',
            workspaceId: 'ws1',
            field: 'email',
            operator: 'is_not_empty',
            value: null,
            points: 10,
            active: true,
            includeWelcome: true,
            position: 0,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ]),
      )
      mockedRoutingRepo.listActiveByWorkspace.mockResolvedValue(ok([]))
      mockedLeadRepo.create.mockResolvedValue(
        ok(createFakeCrmLead({ score: 10, emails: ['a@b.com'] })),
      )

      const dto = expectOk(
        await CrmLeadService.create('u1', 'ws1', {
          name: 'Jane',
          emails: ['a@b.com'],
          phones: [],
          source: 'WhatsApp',
        }),
      )
      expect(dto.score).toBe(10)
      expect(mockedLeadRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ score: 10, createdById: 'u1' }),
      )
    })

    it('should reject a duplicate of an open lead with CRM_LEAD_DUPLICATE', async () => {
      mockMember()
      mockedLeadRepo.findOpenByContacts.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l0', emails: ['jane@acme.com'] })),
      )

      expectErr(
        await CrmLeadService.create('u1', 'ws1', {
          name: 'Jane',
          emails: ['Jane@Acme.com'],
          phones: [],
          source: 'Google Ads',
        }),
        'CRM_LEAD_DUPLICATE',
      )
      expect(mockedLeadRepo.findOpenByContacts).toHaveBeenCalledWith('ws1', {
        emails: ['jane@acme.com'],
        phones: [],
      })
      expect(mockedLeadRepo.create).not.toHaveBeenCalled()
    })

    it('should return FORBIDDEN for a non-member', async () => {
      mockedMembershipRepo.findByUserAndWorkspace.mockResolvedValue(ok(null))
      expectErr(
        await CrmLeadService.create('u1', 'ws1', {
          name: 'Jane',
          emails: ['a@b.com'],
          source: 'Google Ads',
        }),
        'FORBIDDEN',
      )
    })

    it('should fire the lead "created" workflow trigger', async () => {
      mockMember()
      mockNoRules()
      mockedLeadRepo.findOpenByContacts.mockResolvedValue(ok(null))
      mockedLeadRepo.create.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', workspaceId: 'ws1' })),
      )

      expectOk(
        await CrmLeadService.create('u1', 'ws1', {
          name: 'Jane',
          emails: ['a@b.com'],
          source: 'Google Ads',
        }),
      )
      expect(mockedDispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          workspaceId: 'ws1',
          actorUserId: 'u1',
          entity: 'lead',
          event: 'created',
        }),
      )
    })
  })

  describe('intake()', () => {
    const system = {
      kind: 'system' as const,
      createdById: 'owner1',
      via: 'form' as const,
      refId: 'f1',
    }

    it('should refuse any intake channel when the CRM is disabled', async () => {
      vi.mocked(
        WorkspaceModuleAccessRepository.isEnabled,
      ).mockResolvedValueOnce(ok(false))

      expectErr(
        await CrmLeadService.intake('ws1', system, {
          name: 'Jane',
          phones: ['81 99999-0000'],
          source: 'Formulário do site',
        }),
        'MODULE_DISABLED',
      )
      expect(mockedLeadRepo.findOpenByContacts).not.toHaveBeenCalled()
      expect(mockedLeadRepo.create).not.toHaveBeenCalled()
    })

    it('should score, route and attribute a system intake to the channel owner', async () => {
      mockedLeadRepo.findOpenByContacts.mockResolvedValue(ok(null))
      mockedScoringRepo.listActiveByWorkspace.mockResolvedValue(ok([]))
      mockedRoutingRepo.listActiveByWorkspace.mockResolvedValue(
        ok([
          {
            id: 'rr1',
            workspaceId: 'ws1',
            field: 'source',
            operator: 'equals',
            value: 'Formulário do site',
            ownerId: 'seller1',
            active: true,
            position: 0,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ]),
      )
      mockedLeadRepo.create.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', ownerId: 'seller1' })),
      )

      const result = expectOk(
        await CrmLeadService.intake('ws1', system, {
          name: 'Jane',
          phones: ['81 99999-0000'],
          source: 'Formulário do site',
        }),
      )
      expect(result.created).toBe(true)
      expect(mockedLeadRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ createdById: 'owner1', ownerId: 'seller1' }),
      )
      expect(mockedLeadRepo.findOpenByContacts).toHaveBeenCalledWith('ws1', {
        emails: [],
        phones: ['5581999990000', '81999990000'],
      })
      expect(mockedMembershipRepo.findByUserAndWorkspace).not.toHaveBeenCalled()
    })

    it('should record the external key and stay quiet in bulk mode', async () => {
      mockedLeadRepo.findOpenByContacts.mockResolvedValue(ok(null))
      mockedScoringRepo.listActiveByWorkspace.mockResolvedValue(ok([]))
      mockedRoutingRepo.listActiveByWorkspace.mockResolvedValue(ok([]))
      mockedLeadRepo.create.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l9' })),
      )
      vi.mocked(notifyCrmLeadCreated).mockClear()

      expectOk(
        await CrmLeadService.intake(
          'ws1',
          { ...system, via: 'apollo' },
          { name: 'Ana', emails: ['ana@acme.com'], source: 'Apollo' },
          { quiet: true, external: { source: 'apollo', id: 'p1' } },
        ),
      )
      expect(mockedLeadRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ externalSource: 'apollo', externalId: 'p1' }),
      )
      expect(notifyCrmLeadCreated).not.toHaveBeenCalled()
    })

    it('should return the existing open lead instead of duplicating', async () => {
      mockedLeadRepo.findOpenByContacts.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l0' })),
      )

      const result = expectOk(
        await CrmLeadService.intake('ws1', system, {
          name: 'Jane',
          emails: ['jane@acme.com'],
          source: 'Formulário do site',
        }),
      )
      expect(result).toMatchObject({ created: false, lead: { id: 'l0' } })
      expect(mockedLeadRepo.create).not.toHaveBeenCalled()
      expect(mockedDispatch).not.toHaveBeenCalled()
    })

    it('should apply the manual-creation validation (e-mail or phone required)', async () => {
      expectErr(
        await CrmLeadService.intake('ws1', system, {
          name: 'Jane',
          source: 'Formulário do site',
        }),
        'VALIDATION_ERROR',
      )
      expect(mockedLeadRepo.create).not.toHaveBeenCalled()
    })
  })

  describe('convert() (legacy route)', () => {
    it('should reject converting a lead that was not closed as won', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'QUALIFIED' })),
      )

      expectErr(
        await CrmLeadService.convert('u1', 'ws1', 'l1'),
        'CRM_LEAD_STAGE_TRANSITION_INVALID',
      )
      expect(mockedPersonRepo.create).not.toHaveBeenCalled()
    })

    it('should idempotently return the person linked to a won lead', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(
          createFakeCrmLead({
            id: 'l1',
            stage: 'WON',
            closeResult: 'WON',
            convertedPersonId: 'p1',
          }),
        ),
      )
      mockedPersonRepo.findById.mockResolvedValue(
        ok(createFakeCrmPerson({ id: 'p1' })),
      )

      const dto = expectOk(await CrmLeadService.convert('u1', 'ws1', 'l1'))
      expect(dto.id).toBe('p1')
      expect(mockedPersonRepo.create).not.toHaveBeenCalled()
      expect(mockedLeadRepo.update).not.toHaveBeenCalled()
    })
  })

  describe('registerContactAttempt()', () => {
    it('should advance RECEIVED -> IN_SERVICE on the first attempt', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'RECEIVED' })),
      )
      mockedLeadRepo.createContactAttempt.mockResolvedValue(
        ok(createFakeCrmLeadContactAttempt({ leadId: 'l1' })),
      )
      mockedLeadRepo.update.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'IN_SERVICE' })),
      )

      const result = expectOk(
        await CrmLeadService.registerContactAttempt('u1', 'ws1', 'l1', {
          contactedWith: 'Maria',
          channel: 'PHONE',
          outcome: 'ATTEMPTED',
          occurredAt: new Date(),
        }),
      )
      expect(result.lead.stage).toBe('IN_SERVICE')
      expect(mockedLeadRepo.update).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({ stage: 'IN_SERVICE' }),
        expect.objectContaining({
          mode: 'MANUAL',
          source: 'contact-attempt',
          actorId: 'u1',
        }),
      )
    })

    it('should not move a lead already in IN_SERVICE', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'IN_SERVICE' })),
      )
      mockedLeadRepo.createContactAttempt.mockResolvedValue(
        ok(
          createFakeCrmLeadContactAttempt({
            leadId: 'l1',
            outcome: 'ATTEMPTED',
          }),
        ),
      )

      const result = expectOk(
        await CrmLeadService.registerContactAttempt('u1', 'ws1', 'l1', {
          contactedWith: 'Maria',
          channel: 'PHONE',
          outcome: 'ATTEMPTED',
          occurredAt: new Date(),
        }),
      )
      expect(result.lead.stage).toBe('IN_SERVICE')
      expect(mockedLeadRepo.update).not.toHaveBeenCalled()
    })

    it('should reject registering an attempt on a closed lead', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'LOST' })),
      )

      expectErr(
        await CrmLeadService.registerContactAttempt('u1', 'ws1', 'l1', {
          contactedWith: 'Maria',
          channel: 'PHONE',
          outcome: 'ATTEMPTED',
          occurredAt: new Date(),
        }),
        'CRM_LEAD_ALREADY_CLOSED',
      )
    })
  })

  describe('upsertQualification()', () => {
    it('should advance RECEIVED -> QUALIFIED on first save', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'RECEIVED' })),
      )
      mockedLeadRepo.upsertQualification.mockResolvedValue(
        ok(createFakeCrmLeadQualification({ leadId: 'l1' })),
      )
      mockedLeadRepo.update.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'QUALIFIED' })),
      )

      const result = expectOk(
        await CrmLeadService.upsertQualification('u1', 'ws1', 'l1', {
          decisionMakerName: 'Carlos',
          decisionMakerRole: 'CTO',
        }),
      )
      expect(result.lead.stage).toBe('QUALIFIED')
      expect(mockedLeadRepo.update).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({ stage: 'QUALIFIED' }),
        expect.objectContaining({ mode: 'MANUAL', source: 'qualification' }),
      )
    })

    it('should never move a lead already past QUALIFIED backwards', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'IN_SERVICE' })),
      )
      mockedLeadRepo.upsertQualification.mockResolvedValue(
        ok(createFakeCrmLeadQualification({ leadId: 'l1' })),
      )

      const result = expectOk(
        await CrmLeadService.upsertQualification('u1', 'ws1', 'l1', {
          decisionMakerName: 'Carlos',
          decisionMakerRole: 'CTO',
        }),
      )
      expect(result.lead.stage).toBe('IN_SERVICE')
      expect(mockedLeadRepo.update).not.toHaveBeenCalled()
    })
  })

  describe('registerMeeting()', () => {
    it('should reject registering a meeting on a closed lead', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'WON' })),
      )

      expectErr(
        await CrmLeadService.registerMeeting('u1', 'ws1', 'l1', {
          scheduledAt: new Date(),
          format: 'ONLINE',
          interestDetails: 'x',
          identifiedNeed: 'y',
        }),
        'CRM_LEAD_ALREADY_CLOSED',
      )
    })

    it('should advance QUALIFIED -> DEMO_SCHEDULED when the meeting is registered', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'QUALIFIED' })),
      )
      mockedLeadRepo.createMeeting.mockResolvedValue(
        ok(createFakeCrmLeadMeeting({ leadId: 'l1' })),
      )
      mockedLeadRepo.update.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'DEMO_SCHEDULED' })),
      )

      const result = expectOk(
        await CrmLeadService.registerMeeting('u1', 'ws1', 'l1', {
          scheduledAt: new Date(),
          format: 'ONLINE',
          interestDetails: 'x',
          identifiedNeed: 'y',
        }),
      )
      expect(result.lead.stage).toBe('DEMO_SCHEDULED')
      expect(mockedLeadRepo.update).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({ stage: 'DEMO_SCHEDULED' }),
        expect.objectContaining({ mode: 'MANUAL', source: 'meeting' }),
      )
    })

    it('should register a meeting without changing the stage', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'DEMO_DONE' })),
      )
      mockedLeadRepo.createMeeting.mockResolvedValue(
        ok(createFakeCrmLeadMeeting({ leadId: 'l1' })),
      )

      const result = expectOk(
        await CrmLeadService.registerMeeting('u1', 'ws1', 'l1', {
          scheduledAt: new Date(),
          format: 'ONLINE',
          interestDetails: 'x',
          identifiedNeed: 'y',
        }),
      )
      expect(result.lead.stage).toBe('DEMO_DONE')
      expect(mockedLeadRepo.update).not.toHaveBeenCalled()
    })
  })

  describe('createProposal()', () => {
    it('should create a proposal document and advance OPPORTUNITY -> PROPOSAL', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'DEMO_DONE' })),
      )
      mockedLeadRepo.listMeetings.mockResolvedValue(
        ok([createFakeCrmLeadMeeting({ leadId: 'l1' })]),
      )
      mockedDocuments.createProposal.mockResolvedValue(
        ok(createFakeCrmDocumentSummaryDTO({ id: 'd1', leadId: 'l1' })),
      )
      mockedLeadRepo.update.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'PROPOSAL_SENT' })),
      )
      const validUntil = new Date('2026-12-31T12:00:00.000Z')

      const result = expectOk(
        await CrmLeadService.createProposal('u1', 'ws1', 'l1', {
          name: 'Proposta X',
          templateId: 'tpl-1',
          validUntil,
        }),
      )
      expect(result.lead.stage).toBe('PROPOSAL_SENT')
      expect(result.proposal.id).toBe('d1')
      expect(mockedDocuments.createProposal).toHaveBeenCalledWith('u1', 'ws1', {
        title: 'Proposta X',
        templateId: 'tpl-1',
        leadId: 'l1',
        validUntil,
      })
    })

    it('should keep the stage when the document cannot be created', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'DEMO_DONE' })),
      )
      mockedLeadRepo.listMeetings.mockResolvedValue(
        ok([createFakeCrmLeadMeeting({ leadId: 'l1' })]),
      )
      mockedDocuments.createProposal.mockResolvedValue(
        err(documentTemplateNotFound()),
      )

      expectErr(
        await CrmLeadService.createProposal('u1', 'ws1', 'l1', {
          name: 'Proposta X',
        }),
        'DOCUMENT_TEMPLATE_NOT_FOUND',
      )
      expect(mockedLeadRepo.update).not.toHaveBeenCalled()
    })

    it('should reject creating a proposal with no meeting registered', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'DEMO_DONE' })),
      )
      mockedLeadRepo.listMeetings.mockResolvedValue(ok([]))

      expectErr(
        await CrmLeadService.createProposal('u1', 'ws1', 'l1', {
          name: 'Proposta X',
        }),
        'CRM_LEAD_STAGE_REQUIREMENTS_NOT_MET',
      )
    })
  })

  describe('registerProposalPresentation()', () => {
    const input = {
      presentedAt: new Date(),
      format: 'ONLINE' as const,
      amount: 1500,
      interestLevel: 'HIGH' as const,
      interactionsCount: 2,
    }

    it('should register a presentation for the lead proposal document', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'PROPOSAL_SENT' })),
      )
      mockedDocuments.findInWorkspace.mockResolvedValue(
        ok(createFakeDocument({ id: 'd1', leadId: 'l1' })),
      )
      mockedLeadRepo.createProposalPresentation.mockResolvedValue(
        ok(
          createFakeCrmLeadProposalPresentation({
            leadId: 'l1',
            documentId: 'd1',
          }),
        ),
      )

      const result = expectOk(
        await CrmLeadService.registerProposalPresentation(
          'u1',
          'ws1',
          'l1',
          'd1',
          input,
        ),
      )
      expect(result.presentation.leadId).toBe('l1')
      expect(result.presentation.documentId).toBe('d1')
      expect(mockedDocuments.findInWorkspace).toHaveBeenCalledWith('ws1', 'd1')
      expect(mockedLeadRepo.createProposalPresentation).toHaveBeenCalledWith(
        expect.objectContaining({ leadId: 'l1', documentId: 'd1' }),
      )
    })

    it('should reject a document of another lead, not a proposal or gone', async () => {
      const docs = [
        createFakeDocument({ id: 'd1', leadId: 'other' }),
        createFakeDocument({ id: 'd1', leadId: 'l1', kind: 'CONTRACT' }),
        null,
      ]
      for (const doc of docs) {
        mockMember()
        mockedLeadRepo.findById.mockResolvedValue(
          ok(createFakeCrmLead({ id: 'l1', stage: 'PROPOSAL_SENT' })),
        )
        mockedDocuments.findInWorkspace.mockResolvedValue(ok(doc))

        expectErr(
          await CrmLeadService.registerProposalPresentation(
            'u1',
            'ws1',
            'l1',
            'd1',
            input,
          ),
          'CRM_LEAD_PROPOSAL_NOT_FOUND',
        )
      }
      expect(mockedLeadRepo.createProposalPresentation).not.toHaveBeenCalled()
    })
  })

  describe('closeWon()', () => {
    it('should convert the lead to a person when a presentation exists', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'PROPOSAL_SENT' })),
      )
      mockedLeadRepo.listProposalPresentations.mockResolvedValue(
        ok([createFakeCrmLeadProposalPresentation({ leadId: 'l1' })]),
      )
      mockedPersonRepo.findFirstByContacts.mockResolvedValue(ok(null))
      mockedPersonRepo.create.mockResolvedValue(
        ok(createFakeCrmPerson({ id: 'p1' })),
      )
      mockedLeadRepo.update.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'WON' })),
      )

      const dto = expectOk(
        await CrmLeadService.closeWon('u1', 'ws1', 'l1', {
          contractSignedAt: new Date(),
          billingType: 'MONTHLY',
          closedAmount: 1500,
          contractSignedConfirmed: true,
        }),
      )
      expect(dto.id).toBe('p1')
      expect(mockedLeadRepo.update).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({ stage: 'WON', closeResult: 'WON' }),
        expect.objectContaining({
          mode: 'MANUAL',
          source: 'close-won',
          snapshot: { createdPersonId: 'p1' },
        }),
      )
    })

    it('should reuse the person already linked to the lead (no duplicate)', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(
          createFakeCrmLead({
            id: 'l1',
            stage: 'PROPOSAL_SENT',
            convertedPersonId: 'p1',
          }),
        ),
      )
      mockedLeadRepo.listProposalPresentations.mockResolvedValue(
        ok([createFakeCrmLeadProposalPresentation({ leadId: 'l1' })]),
      )
      mockedPersonRepo.findById.mockResolvedValue(
        ok(createFakeCrmPerson({ id: 'p1' })),
      )
      mockedLeadRepo.update.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'WON', closeResult: 'WON' })),
      )

      const dto = expectOk(
        await CrmLeadService.closeWon('u1', 'ws1', 'l1', wonDto),
      )
      expect(dto.id).toBe('p1')
      expect(mockedPersonRepo.create).not.toHaveBeenCalled()
      expect(mockedLeadRepo.update).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({ convertedPersonId: 'p1' }),
        expect.objectContaining({ source: 'close-won' }),
      )
    })

    it('should link an existing workspace person with the same e-mail', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(
          createFakeCrmLead({
            id: 'l1',
            stage: 'PROPOSAL_SENT',
            emails: ['Jane@Acme.com'],
          }),
        ),
      )
      mockedLeadRepo.listProposalPresentations.mockResolvedValue(
        ok([createFakeCrmLeadProposalPresentation({ leadId: 'l1' })]),
      )
      mockedPersonRepo.findFirstByContacts.mockResolvedValue(
        ok(createFakeCrmPerson({ id: 'p9' })),
      )
      mockedLeadRepo.update.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'WON', closeResult: 'WON' })),
      )

      const dto = expectOk(
        await CrmLeadService.closeWon('u1', 'ws1', 'l1', wonDto),
      )
      expect(dto.id).toBe('p9')
      expect(mockedPersonRepo.findFirstByContacts).toHaveBeenCalledWith('ws1', {
        emails: ['jane@acme.com'],
        phones: [],
      })
      expect(mockedPersonRepo.create).not.toHaveBeenCalled()
    })

    it('should fire stage-changed and won lead workflow events', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'PROPOSAL_SENT' })),
      )
      mockedLeadRepo.listProposalPresentations.mockResolvedValue(
        ok([createFakeCrmLeadProposalPresentation({ leadId: 'l1' })]),
      )
      mockedPersonRepo.findFirstByContacts.mockResolvedValue(ok(null))
      mockedPersonRepo.create.mockResolvedValue(
        ok(createFakeCrmPerson({ id: 'p1' })),
      )
      mockedLeadRepo.update.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'WON', closeResult: 'WON' })),
      )

      expectOk(await CrmLeadService.closeWon('u1', 'ws1', 'l1', wonDto))
      expect(mockedDispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          entity: 'lead',
          event: 'updated',
          leadEvents: ['stage-changed', 'won'],
        }),
      )
      expect(ensureCustomerForWonLead).toHaveBeenCalledWith({
        workspaceId: 'ws1',
        leadId: 'l1',
        actorId: 'u1',
      })
    })

    it('should reject closing won without a proposal presentation', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'PROPOSAL_SENT' })),
      )
      mockedLeadRepo.listProposalPresentations.mockResolvedValue(ok([]))

      expectErr(
        await CrmLeadService.closeWon('u1', 'ws1', 'l1', {
          contractSignedAt: new Date(),
          billingType: 'MONTHLY',
          closedAmount: 1500,
          contractSignedConfirmed: true,
        }),
        'CRM_LEAD_STAGE_REQUIREMENTS_NOT_MET',
      )
    })

    it('should reject closing won from a stage before PROPOSAL', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'DEMO_DONE' })),
      )

      expectErr(
        await CrmLeadService.closeWon('u1', 'ws1', 'l1', {
          contractSignedAt: new Date(),
          billingType: 'MONTHLY',
          closedAmount: 1500,
          contractSignedConfirmed: true,
        }),
        'CRM_LEAD_STAGE_TRANSITION_INVALID',
      )
    })
  })

  describe('closeLost()', () => {
    it('should close an early-stage lead as lost without a presentation', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'IN_SERVICE' })),
      )
      mockedLeadRepo.update.mockResolvedValue(
        ok(
          createFakeCrmLead({
            id: 'l1',
            stage: 'LOST',
            closeResult: 'LOST',
          }),
        ),
      )

      const dto = expectOk(
        await CrmLeadService.closeLost('u1', 'ws1', 'l1', {
          lossReason: 'NO_RESPONSE',
        }),
      )
      expect(dto.closeResult).toBe('LOST')
    })

    it('should store the structured loss reason and its legacy label', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'NEGOTIATION' })),
      )
      mockedLeadRepo.update.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'LOST', closeResult: 'LOST' })),
      )

      expectOk(
        await CrmLeadService.closeLost('u1', 'ws1', 'l1', {
          lossReason: 'PROJECT_POSTPONED',
          lossDetail: ' volta em março ',
          lossResumeAt: new Date('2027-03-01T00:00:00Z'),
        }),
      )
      expect(mockedLeadRepo.update).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({
          stage: 'LOST',
          closeResult: 'LOST',
          lossReason: 'PROJECT_POSTPONED',
          lossDetail: 'volta em março',
          lossResumeAt: new Date('2027-03-01T00:00:00Z'),
          lostReason: 'Projeto adiado',
        }),
        expect.objectContaining({ source: 'close-lost' }),
      )
    })

    it('should drop the resume date of a reason that is not a postponement', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'IN_SERVICE' })),
      )
      mockedLeadRepo.update.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'LOST', closeResult: 'LOST' })),
      )

      expectOk(
        await CrmLeadService.closeLost('u1', 'ws1', 'l1', {
          lossReason: 'PRICE',
          lossResumeAt: new Date('2027-03-01T00:00:00Z'),
        }),
      )
      expect(mockedLeadRepo.update).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({ lossReason: 'PRICE', lossResumeAt: null }),
        expect.anything(),
      )
    })

    it('should not create a customer when the lead is lost', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'IN_SERVICE' })),
      )
      mockedLeadRepo.update.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'LOST', closeResult: 'LOST' })),
      )

      expectOk(
        await CrmLeadService.closeLost('u1', 'ws1', 'l1', {
          lossReason: 'PRICE',
        }),
      )
      expect(ensureCustomerForWonLead).not.toHaveBeenCalled()
    })

    it('should fire stage-changed and lost lead workflow events', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'IN_SERVICE' })),
      )
      mockedLeadRepo.update.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'LOST', closeResult: 'LOST' })),
      )

      expectOk(
        await CrmLeadService.closeLost('u1', 'ws1', 'l1', {
          lossReason: 'PRICE',
        }),
      )
      expect(mockedDispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          entity: 'lead',
          event: 'updated',
          leadEvents: ['stage-changed', 'lost'],
        }),
      )
    })

    it('should reject closing an already closed lead', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'LOST' })),
      )

      expectErr(
        await CrmLeadService.closeLost('u1', 'ws1', 'l1', {
          lossReason: 'NO_RESPONSE',
        }),
        'CRM_LEAD_ALREADY_CLOSED',
      )
    })
  })

  describe('reopen()', () => {
    function mockGateRecords(records: {
      attempts?: ('ATTEMPTED' | 'REACHED')[]
      qualified?: boolean
      meeting?: boolean
      proposal?: 'document' | 'legacy'
    }) {
      mockedLeadRepo.listMeetings.mockResolvedValue(
        ok(records.meeting ? [createFakeCrmLeadMeeting({ leadId: 'l1' })] : []),
      )
      mockedLeadRepo.listContactAttempts.mockResolvedValue(
        ok(
          (records.attempts ?? []).map((outcome) =>
            createFakeCrmLeadContactAttempt({ leadId: 'l1', outcome }),
          ),
        ),
      )
      mockedLeadRepo.findQualification.mockResolvedValue(
        ok(
          records.qualified
            ? createFakeCrmLeadQualification({ leadId: 'l1' })
            : null,
        ),
      )
      mockedProposalRepo.findLatestByLeadId.mockResolvedValue(
        ok(
          records.proposal === 'legacy'
            ? { ...createFakeCrmProposal({ leadId: 'l1' }), sections: [] }
            : null,
        ),
      )
      mockedDocuments.latestProposalForLead.mockResolvedValue(
        ok(
          records.proposal === 'document'
            ? createFakeDocument({ leadId: 'l1' })
            : null,
        ),
      )
    }

    it('should reopen at PROPOSAL when a proposal document or legacy proposal exists', async () => {
      for (const proposal of ['document', 'legacy'] as const) {
        mockedLeadRepo.reopen.mockClear()
        mockMember()
        mockedSettingsRepo.findByWorkspace.mockResolvedValue(
          ok(createFakeCrmSettings({ leadReopenStage: 'PROPOSAL_SENT' })),
        )
        mockedLeadRepo.findById.mockResolvedValue(
          ok(createFakeLostCrmLead({ id: 'l1' })),
        )
        mockGateRecords({ attempts: ['REACHED'], qualified: true, proposal })
        mockedLeadRepo.reopen.mockResolvedValue(
          ok(createFakeCrmLead({ id: 'l1', stage: 'PROPOSAL_SENT' })),
        )

        expectOk(
          await CrmLeadService.reopen('u1', 'ws1', 'l1', { reason: 'Retomou' }),
        )
        expect(mockedLeadRepo.reopen).toHaveBeenCalledWith(
          'l1',
          expect.objectContaining({ toStage: 'PROPOSAL_SENT' }),
        )
      }
    })

    it('should move a lost lead back to the first stage by default', async () => {
      mockMember()
      const lost = createFakeLostCrmLead({ id: 'l1' })
      mockedLeadRepo.findById.mockResolvedValue(ok(lost))
      mockGateRecords({})
      mockedLeadRepo.reopen.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'RECEIVED' })),
      )

      const dto = expectOk(
        await CrmLeadService.reopen('u1', 'ws1', 'l1', {
          reason: 'Cliente voltou a responder',
        }),
      )

      expect(dto.stage).toBe('RECEIVED')
      expect(dto.closeResult).toBeNull()
      expect(mockedLeadRepo.reopen).toHaveBeenCalledWith('l1', {
        workspaceId: 'ws1',
        toStage: 'RECEIVED',
        reason: 'Cliente voltou a responder',
        reopenedById: 'u1',
        stageEvent: { mode: 'MANUAL', source: 'reopen', actorId: 'u1' },
      })
    })

    it('should use the configured reopen stage when the lead has its gate records', async () => {
      mockMember()
      mockedSettingsRepo.findByWorkspace.mockResolvedValue(
        ok(createFakeCrmSettings({ leadReopenStage: 'DEMO_SCHEDULED' })),
      )
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeLostCrmLead({ id: 'l1' })),
      )
      mockGateRecords({ attempts: ['REACHED'], qualified: true, meeting: true })
      mockedLeadRepo.reopen.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'DEMO_SCHEDULED' })),
      )

      expectOk(
        await CrmLeadService.reopen('u1', 'ws1', 'l1', { reason: 'Retomou' }),
      )
      expect(mockedLeadRepo.reopen).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({ toStage: 'DEMO_SCHEDULED' }),
      )
    })

    it('should never skip a stage gate: clamps to the furthest stage the records allow', async () => {
      mockMember()
      mockedSettingsRepo.findByWorkspace.mockResolvedValue(
        ok(createFakeCrmSettings({ leadReopenStage: 'PROPOSAL_SENT' })),
      )
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeLostCrmLead({ id: 'l1' })),
      )
      // Só houve tentativa de contato (sem conversa efetiva).
      mockGateRecords({ attempts: ['ATTEMPTED'] })
      mockedLeadRepo.reopen.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'IN_SERVICE' })),
      )

      expectOk(
        await CrmLeadService.reopen('u1', 'ws1', 'l1', { reason: 'Retomou' }),
      )
      expect(mockedLeadRepo.reopen).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({ toStage: 'IN_SERVICE' }),
      )
    })

    it('should fire the stage-changed lead workflow trigger', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeLostCrmLead({ id: 'l1' })),
      )
      mockGateRecords({})
      mockedLeadRepo.reopen.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'RECEIVED' })),
      )

      expectOk(
        await CrmLeadService.reopen('u1', 'ws1', 'l1', { reason: 'Retomou' }),
      )
      expect(mockedDispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          entity: 'lead',
          event: 'updated',
          leadEvents: ['stage-changed'],
        }),
      )
    })

    it('should refuse to reopen a won lead', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'WON', closeResult: 'WON' })),
      )

      expectErr(
        await CrmLeadService.reopen('u1', 'ws1', 'l1', { reason: 'x' }),
        'CRM_LEAD_REOPEN_NOT_ALLOWED',
      )
      expect(mockedLeadRepo.reopen).not.toHaveBeenCalled()
    })

    it('should refuse to reopen a lead that is still open', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1', stage: 'QUALIFIED' })),
      )

      expectErr(
        await CrmLeadService.reopen('u1', 'ws1', 'l1', { reason: 'x' }),
        'CRM_LEAD_REOPEN_NOT_ALLOWED',
      )
    })

    it('should require EDIT on leads', async () => {
      mockedMembershipRepo.findByUserAndWorkspace.mockResolvedValue(
        ok(createFakeMembership({ role: 'VIEWER' })),
      )

      expectErr(
        await CrmLeadService.reopen('u1', 'ws1', 'l1', { reason: 'x' }),
        'FORBIDDEN',
      )
      expect(mockedLeadRepo.findById).not.toHaveBeenCalled()
    })
  })

  describe('listReopenings()', () => {
    it('should list the reopening history of a lead', async () => {
      mockMember()
      mockedLeadRepo.findById.mockResolvedValue(
        ok(createFakeCrmLead({ id: 'l1' })),
      )
      mockedLeadRepo.listReopenings.mockResolvedValue(
        ok([createFakeCrmLeadReopening({ leadId: 'l1', reason: 'Retomou' })]),
      )

      const list = expectOk(
        await CrmLeadService.listReopenings('u1', 'ws1', 'l1'),
      )
      expect(list).toHaveLength(1)
      expect(list[0]?.reason).toBe('Retomou')
      expect(typeof list[0]?.createdAt).toBe('string')
    })
  })
})
