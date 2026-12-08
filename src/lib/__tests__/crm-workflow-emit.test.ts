import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ok } from '@/src/lib/result'

vi.unmock('@/src/lib/crm-workflow/emit')

const mocks = vi.hoisted(() => ({
  findCandidates: vi.fn(),
  dispatch: vi.fn(),
  findLeadId: vi.fn(),
  findLeadById: vi.fn(),
  warn: vi.fn(),
}))

vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: mocks.warn, error: vi.fn() },
}))
vi.mock('@/src/services/crm-workflow-system-trigger.service', () => ({
  CrmWorkflowSystemTriggerService: {
    findCandidates: mocks.findCandidates,
    dispatch: mocks.dispatch,
  },
}))
vi.mock('@/src/repositories/crm-lead-funnel.repository', () => ({
  CrmLeadFunnelRepository: { findLeadId: mocks.findLeadId },
}))
vi.mock('@/src/repositories/crm-lead.repository', () => ({
  CrmLeadRepository: { findById: mocks.findLeadById },
}))

import { emitWorkflowTrigger } from '@/src/lib/crm-workflow/emit'

const candidate = { workflow: { id: 'wf1' } }

beforeEach(() => {
  mocks.findCandidates.mockResolvedValue([candidate])
  mocks.dispatch.mockResolvedValue(1)
  mocks.findLeadId.mockResolvedValue(ok('lead1'))
  mocks.findLeadById.mockResolvedValue(
    ok({ id: 'lead1', convertedPersonId: 'person1' }),
  )
})

describe('emitWorkflowTrigger()', () => {
  it('reads nothing else when no workflow listens to the kind', async () => {
    mocks.findCandidates.mockResolvedValue([])
    const lookup = vi.fn()

    await emitWorkflowTrigger('message-read', {
      workspaceId: 'ws1',
      refId: 'r1',
      lookup,
    })

    expect(lookup).not.toHaveBeenCalled()
    expect(mocks.findLeadId).not.toHaveBeenCalled()
    expect(mocks.dispatch).not.toHaveBeenCalled()
  })

  it('dispatches the stable payload with the lead and person resolved', async () => {
    await emitWorkflowTrigger('link-clicked', {
      workspaceId: 'ws1',
      refId: 'click1',
      email: 'ana@example.com',
      channel: 'EMAIL',
      source: 'campaign',
      occurredAt: new Date('2026-12-01T10:00:00.000Z'),
      data: { url: 'https://x.com/a' },
    })

    expect(mocks.findLeadId).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: 'ws1', email: 'ana@example.com' }),
    )
    expect(mocks.dispatch).toHaveBeenCalledWith([candidate], {
      event: 'link-clicked',
      workspaceId: 'ws1',
      entityType: 'message',
      entityId: null,
      leadId: 'lead1',
      personId: 'person1',
      channel: 'EMAIL',
      source: 'campaign',
      refId: 'click1',
      occurredAt: '2026-12-01T10:00:00.000Z',
      data: { url: 'https://x.com/a' },
      record: {
        id: 'click1',
        leadId: 'lead1',
        personId: 'person1',
        url: 'https://x.com/a',
      },
    })
  })

  it('keeps the ids the host already knows without looking them up', async () => {
    await emitWorkflowTrigger('proposal-sent', {
      workspaceId: 'ws1',
      refId: 'doc1:v1',
      leadId: 'leadX',
      personId: 'personX',
    })

    expect(mocks.findLeadId).not.toHaveBeenCalled()
    expect(mocks.findLeadById).not.toHaveBeenCalled()
    expect(mocks.dispatch.mock.calls[0]?.[1]).toMatchObject({
      leadId: 'leadX',
      personId: 'personX',
    })
  })

  it('uses the lazy lookup only once a workflow listens', async () => {
    const lookup = vi.fn(async () => ({ phone: '5511999990000' }))

    await emitWorkflowTrigger('message-delivered', {
      workspaceId: 'ws1',
      refId: 'm1',
      lookup,
    })

    expect(lookup).toHaveBeenCalledTimes(1)
    expect(mocks.findLeadId).toHaveBeenCalledWith(
      expect.objectContaining({ phone: '5511999990000' }),
    )
  })

  it('emits with null lead and person when none is found', async () => {
    mocks.findLeadId.mockResolvedValue(ok(null))

    await emitWorkflowTrigger('message-replied', {
      workspaceId: 'ws1',
      refId: 'm2',
      phone: '5511000000000',
    })

    expect(mocks.dispatch.mock.calls[0]?.[1]).toMatchObject({
      leadId: null,
      personId: null,
    })
  })

  it('never throws and never rejects: a failure is only logged', async () => {
    mocks.findCandidates.mockRejectedValue(new Error('db down'))

    await expect(
      emitWorkflowTrigger('goal-reached', { workspaceId: 'ws1', refId: 'g1' }),
    ).resolves.toBeUndefined()
    expect(mocks.warn).toHaveBeenCalledWith(
      'crm.workflow.emit_failed',
      expect.objectContaining({ kind: 'goal-reached', refId: 'g1' }),
    )
  })

  it('swallows a failing dispatch too', async () => {
    mocks.dispatch.mockRejectedValue(new Error('runner down'))

    await expect(
      emitWorkflowTrigger('proposal-accepted', {
        workspaceId: 'ws1',
        refId: 'd1',
      }),
    ).resolves.toBeUndefined()
    expect(mocks.warn).toHaveBeenCalled()
  })
})
