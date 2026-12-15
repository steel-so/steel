import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { createFakeCrmSettingsDTO } from '@/src/__tests__/factories/crm-settings.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-activity.repository')
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/src/lib/search/index-hooks', () => ({
  indexSearchDocument: vi.fn(),
}))
vi.mock('@/src/repositories/crm-lead.repository')
vi.mock('@/src/repositories/crm-lead-stage-event.repository')
vi.mock('@/src/repositories/crm-opportunity.repository')
vi.mock('../authz', () => ({
  assertModuleEnabled: vi.fn(),
  assertModuleMember: vi.fn(),
}))
vi.mock('../crm-lead.service', () => ({
  emitLeadUpdated: vi.fn(),
  resolvePersonForLead: vi.fn(),
}))
vi.mock('../crm-lead-stage.service', () => ({
  announceLeadClosed: vi.fn(),
  closingFieldsFor: vi.fn(() => ({
    closeResult: 'WON',
    closedAt: new Date('2026-12-08'),
  })),
  lostFieldsFor: vi.fn((loss: { lossReason: string }) => ({
    closeResult: 'LOST',
    lossReason: loss.lossReason,
  })),
  revertStageEvent: vi.fn(),
}))
vi.mock('../crm-lead-customer-hook', () => ({
  ensureCustomerForWonLead: vi.fn(),
}))
vi.mock('../crm-notification-helpers', () => ({
  notifyCrmStageAutoChanged: vi.fn(),
  notifyCrmLeadQualified: vi.fn(),
}))
vi.mock('../crm-pipeline.service', () => ({
  CrmPipelineService: { resolveDefaultStage: vi.fn() },
}))
vi.mock('../crm-settings.service', () => ({
  CrmSettingsService: { resolve: vi.fn() },
}))

import { auditMutation } from '@/lib/axiom/audit'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadStageEventRepository } from '@/src/repositories/crm-lead-stage-event.repository'
import { CrmOpportunityRepository } from '@/src/repositories/crm-opportunity.repository'
import { assertModuleEnabled, assertModuleMember } from '../authz'
import { resolvePersonForLead } from '../crm-lead.service'
import {
  COMMERCIAL_REFUSAL_SOURCE,
  CrmLeadAutomationService,
} from '../crm-lead-automation.service'
import { ensureCustomerForWonLead } from '../crm-lead-customer-hook'
import { revertStageEvent } from '../crm-lead-stage.service'
import { notifyCrmStageAutoChanged } from '../crm-notification-helpers'
import { CrmPipelineService } from '../crm-pipeline.service'
import { CrmSettingsService } from '../crm-settings.service'

const leadRepo = vi.mocked(CrmLeadRepository)
const eventRepo = vi.mocked(CrmLeadStageEventRepository)
const oppRepo = vi.mocked(CrmOpportunityRepository)
const settingsService = vi.mocked(CrmSettingsService)
const mockedEnabled = vi.mocked(assertModuleEnabled)
const mockedMember = vi.mocked(assertModuleMember)
const mockedPipeline = vi.mocked(CrmPipelineService)
const mockedResolvePerson = vi.mocked(resolvePersonForLead)
const mockedRevert = vi.mocked(revertStageEvent)
const mockedNotify = vi.mocked(notifyCrmStageAutoChanged)
const mockedAudit = vi.mocked(auditMutation)

const base = {
  workspaceId: 'ws1',
  leadId: 'l1',
  source: 'test',
  refId: 'ref1',
}

function givenSettings(
  overrides: Parameters<typeof createFakeCrmSettingsDTO>[0] = {},
) {
  settingsService.resolve.mockResolvedValue(
    ok(createFakeCrmSettingsDTO(overrides)),
  )
}

function givenLead(stage: Parameters<typeof createFakeCrmLead>[0] = {}) {
  const lead = createFakeCrmLead({ id: 'l1', workspaceId: 'ws1', ...stage })
  leadRepo.findById.mockResolvedValue(ok(lead))
  leadRepo.moveStage.mockImplementation(async (_id, data) =>
    ok({ ...lead, ...(data as object) }),
  )
  return lead
}

beforeEach(() => {
  vi.clearAllMocks()
  givenSettings()
  mockedEnabled.mockResolvedValue(ok(undefined as never))
  eventRepo.findAutomaticByKey.mockResolvedValue(ok(null))
  eventRepo.countAutomaticSince.mockResolvedValue(ok(0))
})

describe('CrmLeadAutomationService.trigger()', () => {
  it('should move a lead forward and write an AUTOMATIC event', async () => {
    givenLead({ stage: 'RECEIVED' })

    const result = expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'SERVICE_STARTED',
      }),
    )

    expect(result).toEqual({ applied: true })
    expect(leadRepo.moveStage).toHaveBeenCalledWith(
      'l1',
      { stage: 'IN_SERVICE' },
      expect.objectContaining({
        mode: 'AUTOMATIC',
        event: 'SERVICE_STARTED',
        source: 'test',
        refId: 'ref1',
        actorId: null,
      }),
    )
    expect(mockedAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        targetId: 'l1',
        meta: expect.objectContaining({
          automation: 'SERVICE_STARTED',
          from: 'RECEIVED',
          to: 'IN_SERVICE',
        }),
      }),
    )
  })

  it.each([
    ['LEARN_MORE_CLICK', 'RECEIVED', 'QUALIFIED'],
    ['SERVICE_STARTED', 'QUALIFIED', 'IN_SERVICE'],
    ['DEMO_SCHEDULED', 'IN_SERVICE', 'DEMO_SCHEDULED'],
    ['DEMO_DONE', 'DEMO_SCHEDULED', 'DEMO_DONE'],
    ['PROPOSAL_SENT', 'DEMO_DONE', 'PROPOSAL_SENT'],
  ] as const)('should map %s from %s to %s', async (event, from, to) => {
    givenLead({ stage: from })
    expectOk(await CrmLeadAutomationService.trigger({ ...base, event }))
    expect(leadRepo.moveStage).toHaveBeenCalledWith(
      'l1',
      { stage: to },
      expect.anything(),
    )
  })

  it('should take PROPOSAL_AWAITING_APPROVAL past the default cap only when raised', async () => {
    givenLead({ stage: 'PROPOSAL_SENT' })
    const blocked = expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'PROPOSAL_AWAITING_APPROVAL',
      }),
    )
    expect(blocked).toEqual({ applied: false, reason: 'beyond-max-stage' })

    givenSettings({ funnelAutomationMaxStage: 'AWAITING_APPROVAL' })
    const applied = expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'PROPOSAL_AWAITING_APPROVAL',
      }),
    )
    expect(applied.applied).toBe(true)
  })

  it.each(['WON', 'LOST'] as const)(
    'should never leave a lead out of %s',
    async (closed) => {
      givenLead({ stage: closed })
      const result = expectOk(
        await CrmLeadAutomationService.trigger({
          ...base,
          event: 'SERVICE_STARTED',
        }),
      )
      expect(result).toEqual({ applied: false, reason: 'lead-closed' })
      expect(leadRepo.moveStage).not.toHaveBeenCalled()
    },
  )

  it('should not move a lead backwards or sideways', async () => {
    givenLead({ stage: 'NEGOTIATION' })
    const result = expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'LEARN_MORE_CLICK',
      }),
    )
    expect(result).toEqual({ applied: false, reason: 'not-forward' })
    expect(leadRepo.moveStage).not.toHaveBeenCalled()
  })

  it('should skip when the automation is off', async () => {
    givenSettings({ funnelAutomationEnabled: false })
    const result = expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'SERVICE_STARTED',
      }),
    )
    expect(result).toEqual({ applied: false, reason: 'automation-disabled' })
    expect(leadRepo.findById).not.toHaveBeenCalled()
  })

  it('should skip a disabled event', async () => {
    givenSettings({ funnelAutomationDisabledEvents: ['SERVICE_STARTED'] })
    const result = expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'SERVICE_STARTED',
      }),
    )
    expect(result).toEqual({ applied: false, reason: 'event-disabled' })
  })

  it('should skip when the CRM module is off for the workspace', async () => {
    givenLead({ stage: 'RECEIVED' })
    mockedEnabled.mockResolvedValue(err(forbidden()))
    const result = expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'SERVICE_STARTED',
      }),
    )
    expect(result).toEqual({ applied: false, reason: 'crm-module-disabled' })
  })

  it('should skip a target beyond the configured max stage', async () => {
    givenLead({ stage: 'DEMO_DONE' })
    const result = expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'PROPOSAL_AWAITING_APPROVAL',
      }),
    )
    expect(result).toEqual({ applied: false, reason: 'beyond-max-stage' })
  })

  it('should skip the closing events unless the max stage allows them', async () => {
    givenLead({ stage: 'NEGOTIATION' })
    const result = expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'SALE_CONFIRMED',
      }),
    )
    expect(result.applied).toBe(false)
    expect(mockedResolvePerson).not.toHaveBeenCalled()
  })

  it('should be idempotent per lead, event and refId', async () => {
    givenLead({ stage: 'RECEIVED' })
    eventRepo.findAutomaticByKey.mockResolvedValue(ok({ id: 'e1' } as never))
    const result = expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'SERVICE_STARTED',
      }),
    )
    expect(result).toEqual({ applied: false, reason: 'already-applied' })
    expect(eventRepo.findAutomaticByKey).toHaveBeenCalledWith(
      'l1',
      'SERVICE_STARTED',
      'ref1',
    )
  })

  it('should look the key up with a null refId when none is given', async () => {
    givenLead({ stage: 'RECEIVED' })
    expectOk(
      await CrmLeadAutomationService.trigger({
        workspaceId: 'ws1',
        leadId: 'l1',
        event: 'SERVICE_STARTED',
        source: 'test',
      }),
    )
    expect(eventRepo.findAutomaticByKey).toHaveBeenCalledWith(
      'l1',
      'SERVICE_STARTED',
      null,
    )
  })

  it('should stop at the per-lead daily cap', async () => {
    givenLead({ stage: 'RECEIVED' })
    givenSettings({ funnelAutomationMaxPerLeadPerDay: 2 })
    eventRepo.countAutomaticSince.mockResolvedValue(ok(2))
    const result = expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'SERVICE_STARTED',
      }),
    )
    expect(result).toEqual({ applied: false, reason: 'daily-limit' })
    expect(leadRepo.moveStage).not.toHaveBeenCalled()
  })

  it('should bypass the manual gates of the stage actions', async () => {
    givenLead({ stage: 'RECEIVED' })
    const result = expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'PROPOSAL_SENT',
      }),
    )
    expect(result.applied).toBe(true)
    expect(leadRepo.listMeetings).not.toHaveBeenCalled()
  })

  it('should notify the owner when enabled and stay quiet when not', async () => {
    givenLead({ stage: 'RECEIVED' })
    eventRepo.findAutomaticByKey
      .mockResolvedValueOnce(ok(null))
      .mockResolvedValueOnce(ok({ id: 'e9' } as never))
    expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'SERVICE_STARTED',
      }),
    )
    expect(mockedNotify).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws1',
        historyId: 'e9',
        fromStageLabel: 'Lead recebido',
        toStageLabel: 'Em atendimento',
      }),
    )

    mockedNotify.mockClear()
    givenSettings({ funnelNotifyOwner: false })
    givenLead({ stage: 'RECEIVED' })
    expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        refId: 'ref2',
        event: 'SERVICE_STARTED',
      }),
    )
    expect(mockedNotify).not.toHaveBeenCalled()
  })

  describe('COMMERCIAL_INTEREST', () => {
    beforeEach(() => {
      mockedPipeline.resolveDefaultStage.mockResolvedValue(
        ok({ pipelineId: 'p1', stageId: 's1' } as never),
      )
      oppRepo.findFirstByLead.mockResolvedValue(ok(null))
      oppRepo.create.mockResolvedValue(ok({ id: 'o1' } as never))
    })

    it('should create an opportunity and record it in the snapshot', async () => {
      givenLead({ stage: 'RECEIVED', name: 'Jane', company: 'Acme' })
      const result = expectOk(
        await CrmLeadAutomationService.trigger({
          ...base,
          event: 'COMMERCIAL_INTEREST',
        }),
      )
      expect(result.applied).toBe(true)
      expect(oppRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          workspaceId: 'ws1',
          leadId: 'l1',
          pipelineId: 'p1',
          stageId: 's1',
          name: 'Acme — Jane',
        }),
      )
      expect(leadRepo.moveStage).toHaveBeenCalledWith(
        'l1',
        { stage: 'QUALIFIED' },
        expect.objectContaining({
          snapshot: { createdOpportunityId: 'o1' },
        }),
      )
    })

    it('should not duplicate an existing opportunity', async () => {
      givenLead({ stage: 'QUALIFIED' })
      oppRepo.findFirstByLead.mockResolvedValue(ok({ id: 'o0' } as never))
      const result = expectOk(
        await CrmLeadAutomationService.trigger({
          ...base,
          event: 'COMMERCIAL_INTEREST',
        }),
      )
      expect(result).toEqual({ applied: false, reason: 'opportunity-exists' })
      expect(oppRepo.create).not.toHaveBeenCalled()
    })
  })

  describe('closing events', () => {
    beforeEach(() => {
      givenSettings({ funnelAutomationMaxStage: 'LOST' })
    })

    it('should win the sale and convert the lead into a person', async () => {
      givenLead({ stage: 'NEGOTIATION' })
      mockedResolvePerson.mockResolvedValue(
        ok({ person: { id: 'person1' }, created: true } as never),
      )
      expectOk(
        await CrmLeadAutomationService.trigger({
          ...base,
          event: 'SALE_CONFIRMED',
        }),
      )
      expect(leadRepo.moveStage).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({
          stage: 'WON',
          closeResult: 'WON',
          convertedPersonId: 'person1',
        }),
        expect.objectContaining({ snapshot: { createdPersonId: 'person1' } }),
      )
    })

    it('should register the customer of a won sale, with its opportunity', async () => {
      givenLead({ stage: 'NEGOTIATION' })
      mockedResolvePerson.mockResolvedValue(
        ok({ person: { id: 'person1' }, created: false } as never),
      )
      expectOk(
        await CrmLeadAutomationService.trigger({
          ...base,
          event: 'SALE_CONFIRMED',
          opportunityId: 'opp1',
        }),
      )
      expect(ensureCustomerForWonLead).toHaveBeenCalledWith({
        workspaceId: 'ws1',
        leadId: 'l1',
        opportunityId: 'opp1',
        actorId: null,
      })
    })

    it('should not register a customer when the sale is lost', async () => {
      givenLead({ stage: 'IN_SERVICE' })
      expectOk(
        await CrmLeadAutomationService.trigger({
          ...base,
          event: 'SALE_LOST',
          lossReason: 'PRICE',
        }),
      )
      expect(ensureCustomerForWonLead).not.toHaveBeenCalled()
    })

    it('should not snapshot a person that already existed', async () => {
      givenLead({ stage: 'NEGOTIATION' })
      mockedResolvePerson.mockResolvedValue(
        ok({ person: { id: 'person1' }, created: false } as never),
      )
      expectOk(
        await CrmLeadAutomationService.trigger({
          ...base,
          event: 'SALE_CONFIRMED',
        }),
      )
      expect(leadRepo.moveStage).toHaveBeenCalledWith(
        'l1',
        expect.anything(),
        expect.objectContaining({ snapshot: {} }),
      )
    })

    it('should lose the sale with the reason the trigger carries', async () => {
      givenLead({ stage: 'IN_SERVICE' })
      expectOk(
        await CrmLeadAutomationService.trigger({
          ...base,
          event: 'SALE_LOST',
          lossReason: 'NO_INTEREST',
        }),
      )
      expect(leadRepo.moveStage).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({
          stage: 'LOST',
          closeResult: 'LOST',
          lossReason: 'NO_INTEREST',
        }),
        expect.anything(),
      )
    })

    it('should default to no response only for a lack-of-response source', async () => {
      givenLead({ stage: 'IN_SERVICE' })
      expectOk(
        await CrmLeadAutomationService.trigger({
          ...base,
          source: 'no_response',
          event: 'SALE_LOST',
        }),
      )
      expect(leadRepo.moveStage).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({ stage: 'LOST', lossReason: 'NO_RESPONSE' }),
        expect.anything(),
      )
    })

    it('should skip a SALE_LOST that carries no reason', async () => {
      givenLead({ stage: 'IN_SERVICE' })
      const result = expectOk(
        await CrmLeadAutomationService.trigger({
          ...base,
          event: 'SALE_LOST',
        }),
      )
      expect(result).toEqual({
        applied: false,
        reason: 'loss-reason-required',
      })
      expect(leadRepo.moveStage).not.toHaveBeenCalled()
    })

    it('should propagate a failure resolving the person', async () => {
      givenLead({ stage: 'NEGOTIATION' })
      mockedResolvePerson.mockResolvedValue(err(databaseError('x')))
      expectErr(
        await CrmLeadAutomationService.trigger({
          ...base,
          event: 'SALE_CONFIRMED',
        }),
        'DATABASE_ERROR',
      )
      expect(leadRepo.moveStage).not.toHaveBeenCalled()
    })
  })

  it('should return the repository error instead of throwing', async () => {
    givenLead({ stage: 'RECEIVED' })
    leadRepo.moveStage.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'SERVICE_STARTED',
      }),
      'DATABASE_ERROR',
    )
  })

  it('should turn an unexpected throw into a database error', async () => {
    settingsService.resolve.mockRejectedValue(new Error('boom'))
    expectErr(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'SERVICE_STARTED',
      }),
      'DATABASE_ERROR',
    )
  })

  it('should propagate a settings failure', async () => {
    settingsService.resolve.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'SERVICE_STARTED',
      }),
      'DATABASE_ERROR',
    )
  })
})

describe('CrmLeadAutomationService.trigger() commercial refusal', () => {
  const refusal = {
    ...base,
    event: 'SALE_LOST' as const,
    source: COMMERCIAL_REFUSAL_SOURCE,
    lossReason: 'NO_INTEREST' as const,
  }

  beforeEach(() => {
    eventRepo.listByLead.mockResolvedValue(ok([]))
  })

  it('should close as lost with the default stage ceiling', async () => {
    givenSettings() // funnelAutomationMaxStage stays at NEGOTIATION
    givenLead({ stage: 'QUALIFIED' })

    expect(expectOk(await CrmLeadAutomationService.trigger(refusal))).toEqual({
      applied: true,
    })
    expect(leadRepo.moveStage).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({
        stage: 'LOST',
        lossReason: 'NO_INTEREST',
      }),
      expect.objectContaining({
        mode: 'AUTOMATIC',
        event: 'SALE_LOST',
        source: COMMERCIAL_REFUSAL_SOURCE,
      }),
    )
    expect(mockedAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        meta: expect.objectContaining({
          automation: 'SALE_LOST',
          source: COMMERCIAL_REFUSAL_SOURCE,
          to: 'LOST',
        }),
      }),
    )
  })

  it('should keep the ceiling for any other lost source', async () => {
    givenLead({ stage: 'QUALIFIED' })
    const result = expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'SALE_LOST',
        lossReason: 'NO_INTEREST',
      }),
    )
    expect(result).toEqual({ applied: false, reason: 'requires-confirmation' })
    expect(leadRepo.moveStage).not.toHaveBeenCalled()
  })

  it('should not use the exception with another loss reason', async () => {
    givenLead({ stage: 'QUALIFIED' })
    const result = expectOk(
      await CrmLeadAutomationService.trigger({
        ...refusal,
        lossReason: 'PRICE',
      }),
    )
    expect(result).toMatchObject({ applied: false })
    expect(leadRepo.moveStage).not.toHaveBeenCalled()
  })

  it('should not move a lead that is already won or lost', async () => {
    givenLead({ stage: 'LOST' })
    expect(expectOk(await CrmLeadAutomationService.trigger(refusal))).toEqual({
      applied: false,
      reason: 'lead-closed',
    })
  })

  it('should not move a lead whose temperature was edited by hand', async () => {
    givenLead({ stage: 'QUALIFIED', temperatureManual: true })
    expect(expectOk(await CrmLeadAutomationService.trigger(refusal))).toEqual({
      applied: false,
      reason: 'manual-classification',
    })
    expect(leadRepo.moveStage).not.toHaveBeenCalled()
  })

  it('should not move a lead whose stage was last set by a person', async () => {
    givenLead({ stage: 'QUALIFIED' })
    eventRepo.listByLead.mockResolvedValue(ok([{ mode: 'MANUAL' }] as never))
    expect(expectOk(await CrmLeadAutomationService.trigger(refusal))).toEqual({
      applied: false,
      reason: 'manual-stage',
    })
  })

  it('should respect the daily limit and a disabled automation', async () => {
    givenLead({ stage: 'QUALIFIED' })
    eventRepo.countAutomaticSince.mockResolvedValue(ok(99))
    expect(
      expectOk(await CrmLeadAutomationService.trigger(refusal)),
    ).toMatchObject({ applied: false, reason: 'daily-limit' })

    eventRepo.countAutomaticSince.mockResolvedValue(ok(0))
    givenSettings({ funnelAutomationEnabled: false })
    expect(
      expectOk(await CrmLeadAutomationService.trigger(refusal)),
    ).toMatchObject({ applied: false, reason: 'automation-disabled' })
  })
})

describe('CrmLeadAutomationService.moveTo()', () => {
  const move = {
    workspaceId: 'ws1',
    leadId: 'l1',
    stage: 'QUALIFIED' as const,
    source: 'workflow',
    refId: 'run-1:n1',
  }

  it('should move forward and record a WORKFLOW_ACTION event from the workflow', async () => {
    givenLead({ stage: 'RECEIVED' })

    expect(expectOk(await CrmLeadAutomationService.moveTo(move))).toEqual({
      applied: true,
    })

    expect(leadRepo.moveStage).toHaveBeenCalledWith(
      'l1',
      { stage: 'QUALIFIED' },
      expect.objectContaining({
        mode: 'AUTOMATIC',
        event: 'WORKFLOW_ACTION',
        source: 'workflow',
        refId: 'run-1:n1',
        actorId: null,
      }),
    )
    expect(mockedAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        meta: expect.objectContaining({
          automation: 'WORKFLOW_ACTION',
          source: 'workflow',
          from: 'RECEIVED',
          to: 'QUALIFIED',
        }),
      }),
    )
  })

  it('should announce the move exactly once through the stage notification', async () => {
    givenLead({ stage: 'RECEIVED' })
    eventRepo.findAutomaticByKey
      .mockResolvedValueOnce(ok(null))
      .mockResolvedValueOnce(ok({ id: 'e7' } as never))

    expectOk(await CrmLeadAutomationService.moveTo(move))

    expect(mockedNotify).toHaveBeenCalledTimes(1)
    expect(mockedNotify).toHaveBeenCalledWith(
      expect.objectContaining({
        historyId: 'e7',
        reason: 'WORKFLOW_ACTION',
        toStageLabel: 'Lead qualificado',
      }),
    )
  })

  it('should stay quiet when the workspace does not notify owners', async () => {
    givenSettings({ funnelNotifyOwner: false })
    givenLead({ stage: 'RECEIVED' })

    expectOk(await CrmLeadAutomationService.moveTo(move))

    expect(mockedNotify).not.toHaveBeenCalled()
  })

  it('should be idempotent per refId', async () => {
    givenLead({ stage: 'RECEIVED' })
    eventRepo.findAutomaticByKey.mockResolvedValue(ok({ id: 'done' } as never))

    expect(expectOk(await CrmLeadAutomationService.moveTo(move))).toEqual({
      applied: false,
      reason: 'already-applied',
    })
    expect(eventRepo.findAutomaticByKey).toHaveBeenCalledWith(
      'l1',
      'WORKFLOW_ACTION',
      'run-1:n1',
    )
    expect(leadRepo.moveStage).not.toHaveBeenCalled()
  })

  it.each([
    ['a backward move', { stage: 'IN_SERVICE' }, {}, 'not-forward'],
    ['a closed lead', { stage: 'WON' }, {}, 'lead-closed'],
    [
      'a stage past the manager ceiling',
      { stage: 'RECEIVED' },
      { funnelAutomationMaxStage: 'RECEIVED' },
      'beyond-max-stage',
    ],
    [
      'the automation switched off',
      { stage: 'RECEIVED' },
      { funnelAutomationEnabled: false },
      'automation-disabled',
    ],
  ] as const)('should skip %s', async (_label, lead, settings, reason) => {
    givenSettings(settings)
    givenLead(lead)

    expect(expectOk(await CrmLeadAutomationService.moveTo(move))).toEqual({
      applied: false,
      reason,
    })
    expect(leadRepo.moveStage).not.toHaveBeenCalled()
  })

  it('should stop at the per-lead daily cap', async () => {
    givenLead({ stage: 'RECEIVED' })
    eventRepo.countAutomaticSince.mockResolvedValue(ok(1000))

    expect(expectOk(await CrmLeadAutomationService.moveTo(move))).toEqual({
      applied: false,
      reason: 'daily-limit',
    })
  })

  it('should never close a lead from a workflow', async () => {
    expect(
      expectOk(
        await CrmLeadAutomationService.moveTo({ ...move, stage: 'WON' }),
      ),
    ).toEqual({ applied: false, reason: 'requires-confirmation' })
    expect(
      expectOk(
        await CrmLeadAutomationService.moveTo({ ...move, stage: 'LOST' }),
      ),
    ).toEqual({ applied: false, reason: 'requires-confirmation' })
    expect(leadRepo.moveStage).not.toHaveBeenCalled()
  })

  it('should run every gate and write nothing on a dry run', async () => {
    givenLead({ stage: 'RECEIVED' })

    expect(
      expectOk(
        await CrmLeadAutomationService.moveTo({ ...move, dryRun: true }),
      ),
    ).toEqual({ applied: false, reason: 'dry-run' })
    expect(leadRepo.moveStage).not.toHaveBeenCalled()
    expect(mockedNotify).not.toHaveBeenCalled()
  })

  it('should keep trigger() unchanged for the funnel events', async () => {
    givenLead({ stage: 'RECEIVED' })

    expectOk(
      await CrmLeadAutomationService.trigger({
        ...base,
        event: 'SERVICE_STARTED',
      }),
    )

    expect(leadRepo.moveStage).toHaveBeenCalledWith(
      'l1',
      { stage: 'IN_SERVICE' },
      expect.objectContaining({ event: 'SERVICE_STARTED' }),
    )
  })

  it('should turn an unexpected throw into a database error', async () => {
    givenLead({ stage: 'RECEIVED' })
    leadRepo.moveStage.mockRejectedValue(new Error('boom'))

    expectErr(await CrmLeadAutomationService.moveTo(move), 'DATABASE_ERROR')
  })
})

describe('CrmLeadAutomationService.revert()', () => {
  const automatic = { id: 'e1', mode: 'AUTOMATIC' }

  beforeEach(() => {
    mockedMember.mockResolvedValue(ok(undefined as never))
  })

  it('should revert an automatic event', async () => {
    eventRepo.findById.mockResolvedValue(ok(automatic as never))
    mockedRevert.mockResolvedValue(ok({} as never))
    expectOk(await CrmLeadAutomationService.revert('u1', 'ws1', 'e1'))
    expect(mockedRevert).toHaveBeenCalledWith('u1', 'ws1', automatic)
  })

  it('should refuse a manual event', async () => {
    eventRepo.findById.mockResolvedValue(
      ok({ id: 'e1', mode: 'MANUAL' } as never),
    )
    expectErr(
      await CrmLeadAutomationService.revert('u1', 'ws1', 'e1'),
      'CRM_LEAD_STAGE_EVENT_NOT_REVERTIBLE',
    )
    expect(mockedRevert).not.toHaveBeenCalled()
  })

  it('should require edit access to leads', async () => {
    mockedMember.mockResolvedValue(err(forbidden()))
    expectErr(
      await CrmLeadAutomationService.revert('u1', 'ws1', 'e1'),
      'FORBIDDEN',
    )
    expect(eventRepo.findById).not.toHaveBeenCalled()
  })

  it('should propagate a missing event', async () => {
    eventRepo.findById.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await CrmLeadAutomationService.revert('u1', 'ws1', 'e1'),
      'DATABASE_ERROR',
    )
  })

  it('should propagate a failed revert', async () => {
    eventRepo.findById.mockResolvedValue(ok(automatic as never))
    mockedRevert.mockResolvedValue(err(databaseError('x')) as never)
    expectErr(
      await CrmLeadAutomationService.revert('u1', 'ws1', 'e1'),
      'DATABASE_ERROR',
    )
  })
})
