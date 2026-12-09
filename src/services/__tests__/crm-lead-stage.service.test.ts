import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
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
vi.mock('../authz', () => ({ assertModuleMember: vi.fn() }))
vi.mock('../crm-lead.service', () => ({
  emitLeadUpdated: vi.fn(),
  resolvePersonForLead: vi.fn(),
}))
vi.mock('../crm-notifications', () => ({ notifyCrmDealClosed: vi.fn() }))
vi.mock('../crm-lead-customer-hook', () => ({
  ensureCustomerForWonLead: vi.fn(),
}))
vi.mock('../webhook-emitter', () => ({ emitWebhookEvent: vi.fn() }))

import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadStageEventRepository } from '@/src/repositories/crm-lead-stage-event.repository'
import { assertModuleMember } from '../authz'
import { resolvePersonForLead } from '../crm-lead.service'
import { ensureCustomerForWonLead } from '../crm-lead-customer-hook'
import {
  announceLeadClosed,
  CrmLeadStageService,
  closingFieldsFor,
  lostFieldsFor,
} from '../crm-lead-stage.service'
import { notifyCrmDealClosed } from '../crm-notifications'
import { emitWebhookEvent } from '../webhook-emitter'

const leadRepo = vi.mocked(CrmLeadRepository)
const eventRepo = vi.mocked(CrmLeadStageEventRepository)
const mockedMember = vi.mocked(assertModuleMember)
const mockedResolvePerson = vi.mocked(resolvePersonForLead)

function member(isPrivileged = false) {
  mockedMember.mockResolvedValue(ok({ isPrivileged } as never))
}

function fakeEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: 'e1',
    leadId: 'l1',
    workspaceId: 'ws1',
    fromStage: 'RECEIVED',
    toStage: 'WON',
    mode: 'MANUAL',
    event: null,
    source: 'manual',
    refId: null,
    actorId: 'u1',
    createdAt: new Date('2026-12-08T10:00:00Z'),
    revertedAt: null,
    revertedById: null,
    previousSnapshot: { stage: 'RECEIVED', closeResult: null },
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  member()
})

describe('closingFieldsFor()', () => {
  it('should stamp WON with the result and close date', () => {
    expect(closingFieldsFor('WON')).toMatchObject({
      closeResult: 'WON',
      lostReason: null,
    })
  })

  it('should stamp LOST with the structured reason and its label', () => {
    expect(
      lostFieldsFor({ lossReason: 'PRICE', lossDetail: '  caro  ' }),
    ).toMatchObject({
      closeResult: 'LOST',
      lossReason: 'PRICE',
      lossDetail: 'caro',
      lossResumeAt: null,
      lostReason: 'Preço',
    })
  })

  it('should keep the resume date only for a postponed project', () => {
    const resume = new Date('2027-03-01T00:00:00Z')
    expect(
      lostFieldsFor({ lossReason: 'PROJECT_POSTPONED', lossResumeAt: resume }),
    ).toMatchObject({ lossResumeAt: resume })
    expect(
      lostFieldsFor({ lossReason: 'PRICE', lossResumeAt: resume }),
    ).toMatchObject({ lossResumeAt: null })
  })

  it('should clear every closing field for an open stage', () => {
    expect(closingFieldsFor('NEGOTIATION')).toEqual({
      closeResult: null,
      closedAt: null,
      contractSignedAt: null,
      billingType: null,
      closedAmount: null,
      lostReason: null,
      lostNote: null,
      retryAt: null,
      lossReason: null,
      lossDetail: null,
      lossResumeAt: null,
    })
  })
})

describe('announceLeadClosed()', () => {
  it('should notify and emit the webhook for a closed lead', () => {
    announceLeadClosed('ws1', createFakeCrmLead({ stage: 'WON' }), 'u1')
    expect(notifyCrmDealClosed).toHaveBeenCalledWith(
      expect.objectContaining({ result: 'WON', actorId: 'u1' }),
    )
    expect(emitWebhookEvent).toHaveBeenCalledWith(
      'ws1',
      'crm.deal.won',
      expect.any(Function),
    )
  })

  it('should stay quiet for an open lead', () => {
    announceLeadClosed('ws1', createFakeCrmLead({ stage: 'NEGOTIATION' }), 'u1')
    expect(notifyCrmDealClosed).not.toHaveBeenCalled()
    expect(emitWebhookEvent).not.toHaveBeenCalled()
  })
})

describe('CrmLeadStageService.listEvents()', () => {
  it('should map the history of the lead', async () => {
    leadRepo.findById.mockResolvedValue(ok(createFakeCrmLead({ id: 'l1' })))
    eventRepo.listByLead.mockResolvedValue(ok([fakeEvent()] as never))

    const list = expectOk(
      await CrmLeadStageService.listEvents('u1', 'ws1', 'l1'),
    )
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ id: 'e1', toStage: 'WON', mode: 'MANUAL' })
  })

  it('should require view access', async () => {
    mockedMember.mockResolvedValue(err(forbidden()))
    expectErr(
      await CrmLeadStageService.listEvents('u1', 'ws1', 'l1'),
      'FORBIDDEN',
    )
    expect(leadRepo.findById).not.toHaveBeenCalled()
  })

  it('should propagate a missing lead', async () => {
    leadRepo.findById.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await CrmLeadStageService.listEvents('u1', 'ws1', 'l1'),
      'DATABASE_ERROR',
    )
  })
})

describe('CrmLeadStageService.move()', () => {
  beforeEach(() => {
    leadRepo.findById.mockResolvedValue(
      ok(createFakeCrmLead({ id: 'l1', stage: 'RECEIVED' })),
    )
    leadRepo.moveStage.mockImplementation(async (_id, data) =>
      ok(createFakeCrmLead({ id: 'l1', ...(data as object) })),
    )
  })

  it('should move to any stage with a MANUAL event', async () => {
    const dto = expectOk(
      await CrmLeadStageService.move('u1', 'ws1', 'l1', {
        stage: 'AWAITING_APPROVAL',
      }),
    )
    expect(dto.stage).toBe('AWAITING_APPROVAL')
    expect(leadRepo.moveStage).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({
        stage: 'AWAITING_APPROVAL',
        closeResult: null,
        updatedById: 'u1',
      }),
      { mode: 'MANUAL', source: 'manual', actorId: 'u1', snapshot: {} },
    )
  })

  it('should refuse a move to the current stage', async () => {
    expectErr(
      await CrmLeadStageService.move('u1', 'ws1', 'l1', { stage: 'RECEIVED' }),
      'CRM_LEAD_STAGE_TRANSITION_INVALID',
    )
    expect(leadRepo.moveStage).not.toHaveBeenCalled()
  })

  it('should convert the lead into a person when moved to WON', async () => {
    mockedResolvePerson.mockResolvedValue(
      ok({ person: { id: 'p1' }, created: true } as never),
    )
    expectOk(
      await CrmLeadStageService.move('u1', 'ws1', 'l1', { stage: 'WON' }),
    )
    expect(leadRepo.moveStage).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({
        stage: 'WON',
        closeResult: 'WON',
        convertedPersonId: 'p1',
      }),
      expect.objectContaining({ snapshot: { createdPersonId: 'p1' } }),
    )
    expect(notifyCrmDealClosed).toHaveBeenCalled()
    expect(ensureCustomerForWonLead).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      leadId: 'l1',
      actorId: 'u1',
    })
  })

  it('should not touch customers when moved to another stage', async () => {
    expectOk(
      await CrmLeadStageService.move('u1', 'ws1', 'l1', {
        stage: 'NEGOTIATION',
      }),
    )
    expect(ensureCustomerForWonLead).not.toHaveBeenCalled()
  })

  it('should record the loss reason when moved to LOST', async () => {
    expectOk(
      await CrmLeadStageService.move('u1', 'ws1', 'l1', {
        stage: 'LOST',
        lossReason: 'PRICE',
        lossDetail: 'Achou caro',
      }),
    )
    expect(leadRepo.moveStage).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({
        stage: 'LOST',
        closeResult: 'LOST',
        lossReason: 'PRICE',
        lossDetail: 'Achou caro',
        lostReason: 'Preço',
      }),
      expect.anything(),
    )
    expect(ensureCustomerForWonLead).not.toHaveBeenCalled()
  })

  it('should refuse a move to LOST without a loss reason', async () => {
    expectErr(
      await CrmLeadStageService.move('u1', 'ws1', 'l1', { stage: 'LOST' }),
      'VALIDATION_ERROR',
    )
    expect(leadRepo.moveStage).not.toHaveBeenCalled()
  })

  it('should propagate a failure resolving the person', async () => {
    mockedResolvePerson.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await CrmLeadStageService.move('u1', 'ws1', 'l1', { stage: 'WON' }),
      'DATABASE_ERROR',
    )
    expect(leadRepo.moveStage).not.toHaveBeenCalled()
  })

  it('should return the repository failure', async () => {
    leadRepo.moveStage.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await CrmLeadStageService.move('u1', 'ws1', 'l1', {
        stage: 'QUALIFIED',
      }),
      'DATABASE_ERROR',
    )
  })

  it('should require edit access', async () => {
    mockedMember.mockResolvedValue(err(forbidden()))
    expectErr(
      await CrmLeadStageService.move('u1', 'ws1', 'l1', {
        stage: 'QUALIFIED',
      }),
      'FORBIDDEN',
    )
  })
})

describe('CrmLeadStageService.revert()', () => {
  beforeEach(() => {
    leadRepo.findById.mockResolvedValue(
      ok(createFakeCrmLead({ id: 'l1', stage: 'WON' })),
    )
    eventRepo.listByLead.mockResolvedValue(ok([fakeEvent()] as never))
    eventRepo.revert.mockResolvedValue(ok(undefined as never))
  })

  it('should restore the snapshot and archive what the move created', async () => {
    eventRepo.findById.mockResolvedValue(
      ok(
        fakeEvent({
          previousSnapshot: {
            stage: 'RECEIVED',
            createdPersonId: 'p1',
            createdOpportunityId: 'o1',
          },
        }) as never,
      ),
    )
    expectOk(await CrmLeadStageService.revert('u1', 'ws1', 'l1', 'e1'))
    expect(eventRepo.revert).toHaveBeenCalledWith(
      'e1',
      expect.objectContaining({
        leadId: 'l1',
        revertedById: 'u1',
        archivePersonId: 'p1',
        deleteOpportunityId: 'o1',
        restore: expect.objectContaining({ stage: 'RECEIVED' }),
        undo: { fromStage: 'WON', toStage: 'RECEIVED' },
      }),
    )
  })

  it('should let the author of a manual move revert it', async () => {
    eventRepo.findById.mockResolvedValue(ok(fakeEvent() as never))
    expectOk(await CrmLeadStageService.revert('u1', 'ws1', 'l1', 'e1'))
  })

  it('should refuse another editor on a manual move', async () => {
    eventRepo.findById.mockResolvedValue(
      ok(fakeEvent({ actorId: 'someone-else' }) as never),
    )
    expectErr(
      await CrmLeadStageService.revert('u1', 'ws1', 'l1', 'e1'),
      'CRM_LEAD_STAGE_EVENT_NOT_REVERTIBLE',
    )
    expect(eventRepo.revert).not.toHaveBeenCalled()
  })

  it('should let a manager revert a manual move of someone else', async () => {
    member(true)
    eventRepo.findById.mockResolvedValue(
      ok(fakeEvent({ actorId: 'someone-else' }) as never),
    )
    expectOk(await CrmLeadStageService.revert('u1', 'ws1', 'l1', 'e1'))
  })

  it('should let any editor revert an automatic move', async () => {
    eventRepo.findById.mockResolvedValue(
      ok(fakeEvent({ mode: 'AUTOMATIC', actorId: null }) as never),
    )
    expectOk(await CrmLeadStageService.revert('u1', 'ws1', 'l1', 'e1'))
  })

  it.each([
    ['already reverted', { revertedAt: new Date() }],
    ['a revert event', { source: 'revert' }],
    ['without a snapshot', { previousSnapshot: null }],
  ])('should refuse an event %s', async (_, overrides) => {
    eventRepo.findById.mockResolvedValue(ok(fakeEvent(overrides) as never))
    expectErr(
      await CrmLeadStageService.revert('u1', 'ws1', 'l1', 'e1'),
      'CRM_LEAD_STAGE_EVENT_NOT_REVERTIBLE',
    )
    expect(eventRepo.revert).not.toHaveBeenCalled()
  })

  it('should refuse when a later change superseded the event', async () => {
    eventRepo.findById.mockResolvedValue(ok(fakeEvent() as never))
    eventRepo.listByLead.mockResolvedValue(
      ok([
        fakeEvent({ id: 'e2', createdAt: new Date('2026-12-08T11:00:00Z') }),
        fakeEvent(),
      ] as never),
    )
    expectErr(
      await CrmLeadStageService.revert('u1', 'ws1', 'l1', 'e1'),
      'CRM_LEAD_STAGE_EVENT_NOT_REVERTIBLE',
    )
  })

  it('should ignore later events that were themselves reverted', async () => {
    eventRepo.findById.mockResolvedValue(ok(fakeEvent() as never))
    eventRepo.listByLead.mockResolvedValue(
      ok([
        fakeEvent({
          id: 'e2',
          createdAt: new Date('2026-12-08T11:00:00Z'),
          revertedAt: new Date(),
        }),
        fakeEvent(),
      ] as never),
    )
    expectOk(await CrmLeadStageService.revert('u1', 'ws1', 'l1', 'e1'))
  })

  it('should propagate a repository failure', async () => {
    eventRepo.findById.mockResolvedValue(ok(fakeEvent() as never))
    eventRepo.revert.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await CrmLeadStageService.revert('u1', 'ws1', 'l1', 'e1'),
      'DATABASE_ERROR',
    )
  })

  it('should require edit access', async () => {
    mockedMember.mockResolvedValue(err(forbidden()))
    expectErr(
      await CrmLeadStageService.revert('u1', 'ws1', 'l1', 'e1'),
      'FORBIDDEN',
    )
  })
})
