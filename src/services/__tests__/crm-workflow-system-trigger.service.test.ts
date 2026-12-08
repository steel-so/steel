import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildTriggerPayload } from '@/src/lib/crm-workflow/triggers'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-workflow.repository')
vi.mock('@/src/repositories/crm-workflow-trigger.repository')
vi.mock('@/src/services/crm-workflow-runner')

import {
  CrmWorkflowRepository,
  CrmWorkflowRunRepository,
} from '@/src/repositories/crm-workflow.repository'
import { CrmWorkflowTriggerRepository } from '@/src/repositories/crm-workflow-trigger.repository'
import { dbError } from '@/src/repositories/db-error'
import { runCrmWorkflow } from '../crm-workflow-runner'
import {
  CrmWorkflowSystemTriggerService,
  startSystemTriggerRun,
  systemTriggerOf,
} from '../crm-workflow-system-trigger.service'

const workflows = vi.mocked(CrmWorkflowRepository)
const runs = vi.mocked(CrmWorkflowRunRepository)
const triggers = vi.mocked(CrmWorkflowTriggerRepository)
const runner = vi.mocked(runCrmWorkflow)

function workflowWith(id: string, data: Record<string, unknown> | null) {
  return {
    id,
    workspaceId: 'ws1',
    createdById: 'owner1',
    activeVersion: {
      id: `v-${id}`,
      definition: {
        trigger: { id: 'trigger', position: { x: 0, y: 0 }, data },
        nodes: [],
        edges: [],
      },
    },
  } as never
}

const payloadOf = (
  kind: Parameters<typeof buildTriggerPayload>[0],
  extra: Partial<Parameters<typeof buildTriggerPayload>[1]> = {},
) => buildTriggerPayload(kind, { workspaceId: 'ws1', refId: 'ref1', ...extra })

beforeEach(() => {
  triggers.claim.mockResolvedValue(ok(true))
  triggers.release.mockResolvedValue(undefined)
  runs.create.mockResolvedValue(ok({ id: 'run1' } as never))
  runner.mockResolvedValue(undefined as never)
})

describe('systemTriggerOf()', () => {
  it('returns the trigger of a system kind only', () => {
    expect(
      systemTriggerOf(workflowWith('a', { type: 'link-clicked' }))?.trigger,
    ).toMatchObject({ type: 'link-clicked' })
    expect(
      systemTriggerOf(
        workflowWith('b', { type: 'launch-manually', inputs: [] }),
      ),
    ).toBeNull()
    expect(systemTriggerOf(workflowWith('c', null))).toBeNull()
    expect(
      systemTriggerOf({ id: 'd', activeVersion: null } as never),
    ).toBeNull()
  })
})

describe('CrmWorkflowSystemTriggerService.findCandidates()', () => {
  it('keeps only the active workflows listening to the kind', async () => {
    workflows.findActiveByWorkspace.mockResolvedValue(
      ok([
        workflowWith('match', { type: 'message-read' }),
        workflowWith('other', { type: 'message-delivered' }),
        workflowWith('record', { type: 'record-is-created', entity: 'lead' }),
      ]),
    )

    const found = await CrmWorkflowSystemTriggerService.findCandidates(
      'ws1',
      'message-read',
    )

    expect(found.map((candidate) => candidate.workflow.id)).toEqual(['match'])
  })

  it('returns nothing when the workflows cannot be read', async () => {
    workflows.findActiveByWorkspace.mockResolvedValue(
      err(dbError('boom', new Error('x'))),
    )
    expect(
      await CrmWorkflowSystemTriggerService.findCandidates(
        'ws1',
        'message-read',
      ),
    ).toEqual([])
  })
})

describe('CrmWorkflowSystemTriggerService.dispatch()', () => {
  const candidate = (id: string, data: Record<string, unknown>) =>
    ({
      workflow: workflowWith(id, data),
      ...(systemTriggerOf(workflowWith(id, data)) ?? {}),
    }) as never

  it('starts one run per matching workflow, acting as its creator', async () => {
    const started = await CrmWorkflowSystemTriggerService.dispatch(
      [
        candidate('w1', { type: 'message-delivered' }),
        candidate('w2', { type: 'message-delivered', channel: 'EMAIL' }),
      ],
      payloadOf('message-delivered', { channel: 'EMAIL' }),
    )

    expect(started).toBe(2)
    expect(runs.create).toHaveBeenCalledTimes(2)
    expect(runs.create).toHaveBeenCalledWith(
      expect.objectContaining({
        workflowId: 'w1',
        triggerType: 'MESSAGE_DELIVERED',
        startedById: null,
      }),
    )
    expect(runner).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws1',
        actingUserId: 'owner1',
        triggerType: 'message-delivered',
        testMode: false,
      }),
    )
  })

  it('skips the workflows whose filters reject the event', async () => {
    const started = await CrmWorkflowSystemTriggerService.dispatch(
      [candidate('w1', { type: 'message-delivered', channel: 'WHATSAPP' })],
      payloadOf('message-delivered', { channel: 'EMAIL' }),
    )

    expect(started).toBe(0)
    expect(triggers.claim).not.toHaveBeenCalled()
    expect(runs.create).not.toHaveBeenCalled()
  })

  it('is idempotent: an event a workflow already started from is skipped', async () => {
    triggers.claim
      .mockResolvedValueOnce(ok(true))
      .mockResolvedValueOnce(ok(false))
    const target = candidate('w1', { type: 'proposal-sent' })
    const payload = payloadOf('proposal-sent', { refId: 'doc1:v1' })

    expect(
      await CrmWorkflowSystemTriggerService.dispatch([target], payload),
    ).toBe(1)
    expect(
      await CrmWorkflowSystemTriggerService.dispatch([target], payload),
    ).toBe(0)

    expect(triggers.claim).toHaveBeenCalledWith({
      workflowId: 'w1',
      workspaceId: 'ws1',
      dedupeKey: 'proposal-sent:doc1:v1',
    })
    expect(runs.create).toHaveBeenCalledTimes(1)
  })

  it('claims per workflow: two workflows both run for the same event', async () => {
    await CrmWorkflowSystemTriggerService.dispatch(
      [
        candidate('w1', { type: 'proposal-sent' }),
        candidate('w2', { type: 'proposal-sent' }),
      ],
      payloadOf('proposal-sent'),
    )

    const claimed = triggers.claim.mock.calls.map(([input]) => input.workflowId)
    expect(claimed).toEqual(['w1', 'w2'])
  })

  it('gives the claim back when the run cannot be created', async () => {
    runs.create.mockResolvedValue(err(dbError('boom', new Error('x'))))

    const started = await CrmWorkflowSystemTriggerService.dispatch(
      [candidate('w1', { type: 'goal-reached' })],
      payloadOf('goal-reached'),
    )

    expect(started).toBe(0)
    expect(triggers.release).toHaveBeenCalledWith('w1', 'goal-reached:ref1')
    expect(runner).not.toHaveBeenCalled()
  })

  it('keeps going when one workflow throws', async () => {
    triggers.claim
      .mockRejectedValueOnce(new Error('db'))
      .mockResolvedValue(ok(true))

    const started = await CrmWorkflowSystemTriggerService.dispatch(
      [
        candidate('w1', { type: 'goal-reached' }),
        candidate('w2', { type: 'goal-reached' }),
      ],
      payloadOf('goal-reached'),
    )

    expect(started).toBe(1)
  })

  it('does not let a failing run reject the dispatch', async () => {
    runner.mockRejectedValue(new Error('runner failed'))

    await expect(
      CrmWorkflowSystemTriggerService.dispatch(
        [candidate('w1', { type: 'goal-reached' })],
        payloadOf('goal-reached'),
      ),
    ).resolves.toBe(1)
  })
})

describe('startSystemTriggerRun()', () => {
  it('does nothing for a workflow with no active version', async () => {
    const ran = await startSystemTriggerRun({
      workflow: { id: 'w', activeVersion: null } as never,
      definition: {} as never,
      trigger: { type: 'goal-reached' },
      payload: payloadOf('goal-reached'),
    })
    expect(ran).toBe(false)
    expect(triggers.claim).not.toHaveBeenCalled()
  })
})
