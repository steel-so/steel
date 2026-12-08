import { createId } from '@paralleldrive/cuid2'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ok } from '@/src/lib/result'
import type { CrmWorkflowNode } from '@/src/schemas/crm-workflow.schema'

const db = vi.hoisted(() => ({
  crmMailingList: { findFirst: vi.fn() },
  crmMailingListMember: {
    findFirst: vi.fn(),
    create: vi.fn(),
    delete: vi.fn(),
  },
  crmLeadScoreEvent: { findFirst: vi.fn(), create: vi.fn() },
  crmLead: { update: vi.fn() },
  crmOpportunity: { findFirst: vi.fn(), create: vi.fn(), count: vi.fn() },
  crmTask: { findFirst: vi.fn(), create: vi.fn(), count: vi.fn() },
  whatsAppConversation: { findFirst: vi.fn(), update: vi.fn() },
  whatsAppTeamMember: { findMany: vi.fn() },
  $transaction: vi.fn(),
}))
vi.mock('@/src/lib/prisma', () => ({ prisma: db }))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))

vi.mock('@/src/repositories/crm-lead.repository', () => ({
  CrmLeadRepository: { findById: vi.fn(), moveStage: vi.fn() },
}))
vi.mock('@/src/repositories/crm-lead-signal.repository', () => ({
  CrmLeadSignalRepository: { findOpenLeadIds: vi.fn() },
}))
vi.mock('@/src/repositories/crm-lead-stage-event.repository', () => ({
  CrmLeadStageEventRepository: {
    findAutomaticByKey: vi.fn(),
    countAutomaticSince: vi.fn(),
  },
}))
vi.mock('../crm-settings.service', () => ({
  CrmSettingsService: { resolve: vi.fn() },
}))
vi.mock('../crm-pipeline.service', () => ({
  CrmPipelineService: { resolveDefaultStage: vi.fn() },
}))
vi.mock('../crm-opportunity-owner.service', () => ({
  CrmOpportunityOwnerService: {
    routeForCreate: vi.fn(),
    notifyRouted: vi.fn(),
  },
}))
vi.mock('../notification-emitter', () => ({ emitNotification: vi.fn() }))

import { createFakeCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadSignalRepository } from '@/src/repositories/crm-lead-signal.repository'
import { CrmLeadStageEventRepository } from '@/src/repositories/crm-lead-stage-event.repository'
import { CrmOpportunityOwnerService } from '../crm-opportunity-owner.service'
import { CrmPipelineService } from '../crm-pipeline.service'
import { CrmSettingsService } from '../crm-settings.service'
import {
  type ActionContext,
  executeAutomationAction,
} from '../crm-workflow-actions'
import { emitNotification } from '../notification-emitter'

const WS = 'ws-1'

function ctx(overrides: Partial<ActionContext> = {}): ActionContext {
  return {
    runId: 'run-1',
    workspaceId: WS,
    actingUserId: 'user-1',
    scope: {
      trigger: {
        payload: { entityType: 'lead' },
        record: {
          id: 'lead-1',
          name: 'Ana',
          emails: ['ana@acme.com'],
          phones: ['+55 11 98888-7777'],
          ownerId: 'owner-1',
        },
      },
      steps: {},
    },
    testMode: false,
    resolve: (expression) => expression ?? '',
    ...overrides,
  }
}

function node(data: CrmWorkflowNode['data'], id = 'n1'): CrmWorkflowNode {
  return { id, position: { x: 0, y: 0 }, data }
}

const lead = (overrides: Record<string, unknown> = {}) =>
  createFakeCrmLead({
    id: 'lead-1',
    workspaceId: WS,
    phones: ['5511988887777'],
    ownerId: 'owner-1',
    score: 20,
    ...overrides,
  })

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(CrmLeadRepository.findById).mockResolvedValue(ok(lead()) as never)
})

describe('executeAutomationAction()', () => {
  it('returns null for a node type it does not own', async () => {
    expect(
      await executeAutomationAction(
        node({ type: 'filter', conditions: [] }),
        ctx(),
      ),
    ).toBeNull()
  })

  describe('add-to-list / remove-from-list', () => {
    const add = node({ type: 'add-to-list', listId: 'list-1' })
    const remove = node({ type: 'remove-from-list', listId: 'list-1' })

    it('adds the contact once', async () => {
      db.crmMailingList.findFirst.mockResolvedValue({
        id: 'list-1',
        name: 'VIP',
      })
      db.crmMailingListMember.findFirst.mockResolvedValue(null)

      const result = await executeAutomationAction(add, ctx())

      expect(result?.output).toMatchObject({ added: true, list: 'VIP' })
      expect(db.crmMailingListMember.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          mailingListId: 'list-1',
          email: 'ana@acme.com',
        }),
      })
    })

    it('does not duplicate a member already on the list', async () => {
      db.crmMailingList.findFirst.mockResolvedValue({
        id: 'list-1',
        name: 'VIP',
      })
      db.crmMailingListMember.findFirst.mockResolvedValue({ id: 'm1' })

      const result = await executeAutomationAction(add, ctx())

      expect(result?.output).toMatchObject({ already: true })
      expect(db.crmMailingListMember.create).not.toHaveBeenCalled()
    })

    it('skips when the list is gone or the contact has no address', async () => {
      db.crmMailingList.findFirst.mockResolvedValue(null)
      expect((await executeAutomationAction(add, ctx()))?.output).toMatchObject(
        {
          skipped: true,
          reason: 'list-not-found',
        },
      )

      const empty = ctx({
        scope: { trigger: { record: { id: 'x' } }, steps: {} },
      })
      expect((await executeAutomationAction(add, empty))?.output).toMatchObject(
        {
          skipped: true,
          reason: 'no-contact',
        },
      )
    })

    it('removes a member and tolerates an absent one', async () => {
      db.crmMailingList.findFirst.mockResolvedValue({
        id: 'list-1',
        name: 'VIP',
      })
      db.crmMailingListMember.findFirst.mockResolvedValueOnce({ id: 'm1' })
      expect(
        (await executeAutomationAction(remove, ctx()))?.output,
      ).toMatchObject({ removed: true })
      expect(db.crmMailingListMember.delete).toHaveBeenCalledWith({
        where: { id: 'm1' },
      })

      db.crmMailingListMember.findFirst.mockResolvedValueOnce(null)
      expect(
        (await executeAutomationAction(remove, ctx()))?.output,
      ).toMatchObject({ absent: true })
    })

    it('only simulates in a test run', async () => {
      const result = await executeAutomationAction(add, ctx({ testMode: true }))
      expect(result?.output).toMatchObject({ simulated: true })
      expect(db.crmMailingListMember.create).not.toHaveBeenCalled()
    })
  })

  describe('change-score', () => {
    it.each([
      ['add', 5, 25],
      ['subtract', 5, 15],
      ['subtract', 99, 0],
      ['set', 7, 7],
    ] as const)('%s %i leaves the score at %i', async (mode, points, after) => {
      db.crmLeadScoreEvent.findFirst.mockResolvedValue(null)
      db.$transaction.mockResolvedValue([])

      const result = await executeAutomationAction(
        node({ type: 'change-score', mode, points }),
        ctx(),
      )

      expect(result?.output).toMatchObject({ before: 20, after })
      expect(db.crmLeadScoreEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          leadId: 'lead-1',
          ruleId: 'workflow',
          eventKey: 'run-1:n1',
          points: after - 20,
        }),
      })
    })

    it('does not book the same step twice', async () => {
      db.crmLeadScoreEvent.findFirst.mockResolvedValue({ id: 'e1' })
      const result = await executeAutomationAction(
        node({ type: 'change-score', mode: 'add', points: 5 }),
        ctx(),
      )
      expect(result?.output).toMatchObject({ already: true })
      expect(db.$transaction).not.toHaveBeenCalled()
    })

    it('skips when no lead is found', async () => {
      vi.mocked(CrmLeadRepository.findById).mockResolvedValue({
        ok: false,
        error: { code: 'NOT_FOUND', message: 'x' },
      } as never)
      const result = await executeAutomationAction(
        node({ type: 'change-score', mode: 'add', points: 5 }),
        ctx(),
      )
      expect(result?.output).toMatchObject({ skipped: true, reason: 'no-lead' })
    })

    it('finds the lead of the contact when the record is not a lead', async () => {
      vi.mocked(CrmLeadSignalRepository.findOpenLeadIds).mockResolvedValue(
        ok(['lead-1']),
      )
      db.crmLeadScoreEvent.findFirst.mockResolvedValue({ id: 'e1' })
      const personRun = ctx({
        scope: {
          trigger: {
            payload: {},
            record: { id: 'p1', emails: ['ana@acme.com'] },
          },
          steps: {},
        },
      })
      await executeAutomationAction(
        node({ type: 'change-score', mode: 'add', points: 5 }),
        personRun,
      )
      expect(CrmLeadSignalRepository.findOpenLeadIds).toHaveBeenCalledWith(
        WS,
        expect.objectContaining({ email: 'ana@acme.com' }),
      )
    })
  })

  describe('change-classification', () => {
    it('sets the temperature and locks it as manual', async () => {
      const result = await executeAutomationAction(
        node({ type: 'change-classification', temperature: 'HOT' }),
        ctx(),
      )
      expect(db.crmLead.update).toHaveBeenCalledWith({
        where: { id: 'lead-1' },
        data: { temperature: 'HOT', temperatureManual: true },
      })
      expect(result?.output).toMatchObject({ to: 'HOT' })
    })
  })

  describe('change-stage', () => {
    const stageNode = (stage: 'QUALIFIED' | 'PROPOSAL_SENT' | 'WON') =>
      node({ type: 'change-stage', stage })

    function settings(overrides: Record<string, unknown> = {}) {
      vi.mocked(CrmSettingsService.resolve).mockResolvedValue(
        ok({
          funnelAutomationEnabled: true,
          funnelAutomationMaxStage: 'PROPOSAL_SENT',
          funnelAutomationMaxPerLeadPerDay: 5,
          ...overrides,
        }) as never,
      )
      vi.mocked(
        CrmLeadStageEventRepository.findAutomaticByKey,
      ).mockResolvedValue(ok(null) as never)
      vi.mocked(
        CrmLeadStageEventRepository.countAutomaticSince,
      ).mockResolvedValue(ok(0) as never)
      vi.mocked(CrmLeadRepository.moveStage).mockResolvedValue(
        ok(lead()) as never,
      )
    }

    it('moves the lead forward within the limits', async () => {
      vi.mocked(CrmLeadRepository.findById).mockResolvedValue(
        ok(lead({ stage: 'RECEIVED' })) as never,
      )
      settings()

      const result = await executeAutomationAction(
        stageNode('QUALIFIED'),
        ctx(),
      )

      expect(result?.output).toMatchObject({
        from: 'RECEIVED',
        to: 'QUALIFIED',
      })
      expect(CrmLeadRepository.moveStage).toHaveBeenCalledWith(
        'lead-1',
        { stage: 'QUALIFIED' },
        expect.objectContaining({
          mode: 'AUTOMATIC',
          source: 'workflow',
          refId: 'run-1:n1',
        }),
      )
    })

    it.each([
      ['a backward move', 'IN_SERVICE', 'QUALIFIED', {}, 'not-forward'],
      ['a closed lead', 'WON', 'QUALIFIED', {}, 'lead-closed'],
      ['a closing stage', 'RECEIVED', 'WON', {}, 'requires-confirmation'],
      [
        'a stage past the manager limit',
        'RECEIVED',
        'PROPOSAL_SENT',
        { funnelAutomationMaxStage: 'QUALIFIED' },
        'beyond-max-stage',
      ],
      [
        'the funnel automation switched off',
        'RECEIVED',
        'QUALIFIED',
        { funnelAutomationEnabled: false },
        'automation-disabled',
      ],
    ] as const)('skips %s', async (_label, from, target, overrides, reason) => {
      vi.mocked(CrmLeadRepository.findById).mockResolvedValue(
        ok(lead({ stage: from })) as never,
      )
      settings(overrides)

      const result = await executeAutomationAction(stageNode(target), ctx())

      expect(result?.output).toMatchObject({ skipped: true, reason })
      expect(CrmLeadRepository.moveStage).not.toHaveBeenCalled()
    })

    it('skips when the daily limit is reached or the step already ran', async () => {
      vi.mocked(CrmLeadRepository.findById).mockResolvedValue(
        ok(lead({ stage: 'RECEIVED' })) as never,
      )
      settings()
      vi.mocked(
        CrmLeadStageEventRepository.countAutomaticSince,
      ).mockResolvedValue(ok(5) as never)
      expect(
        (await executeAutomationAction(stageNode('QUALIFIED'), ctx()))?.output,
      ).toMatchObject({ reason: 'daily-limit' })

      vi.mocked(
        CrmLeadStageEventRepository.findAutomaticByKey,
      ).mockResolvedValue(ok({ id: 'ev' }) as never)
      expect(
        (await executeAutomationAction(stageNode('QUALIFIED'), ctx()))?.output,
      ).toMatchObject({ reason: 'already-applied' })
    })
  })

  describe('conversation actions', () => {
    const conversation = { id: 'conv-1', aiActive: false }

    it('starts the AI on the lead conversation', async () => {
      db.whatsAppConversation.findFirst.mockResolvedValue(conversation)
      const result = await executeAutomationAction(
        node({ type: 'start-ai-attendance' }),
        ctx(),
      )
      expect(db.whatsAppConversation.update).toHaveBeenCalledWith({
        where: { id: 'conv-1' },
        data: { aiActive: true, aiHandoff: false },
      })
      expect(result?.output).toMatchObject({ aiActive: true })
    })

    it('leaves a conversation that already has the AI on', async () => {
      db.whatsAppConversation.findFirst.mockResolvedValue({
        ...conversation,
        aiActive: true,
      })
      await executeAutomationAction(
        node({ type: 'start-ai-attendance' }),
        ctx(),
      )
      expect(db.whatsAppConversation.update).not.toHaveBeenCalled()
    })

    it('skips when the lead has no conversation', async () => {
      db.whatsAppConversation.findFirst.mockResolvedValue(null)
      const result = await executeAutomationAction(
        node({ type: 'start-ai-attendance' }),
        ctx(),
      )
      expect(result?.output).toMatchObject({ reason: 'no-conversation' })
    })

    it('hands the conversation to a person, stops the AI and notifies them', async () => {
      db.whatsAppConversation.findFirst.mockResolvedValue({
        ...conversation,
        aiActive: true,
      })
      const result = await executeAutomationAction(
        node({
          type: 'handoff-to-human',
          assigneeId: 'agent-1',
          teamId: 'team-1',
        }),
        ctx(),
      )
      expect(db.whatsAppConversation.update).toHaveBeenCalledWith({
        where: { id: 'conv-1' },
        data: {
          aiActive: false,
          aiHandoff: true,
          assignedUserId: 'agent-1',
          teamId: 'team-1',
        },
      })
      expect(emitNotification).toHaveBeenCalledWith(
        expect.objectContaining({ recipients: ['agent-1'] }),
      )
      expect(result?.output).toMatchObject({ aiActive: false })
    })

    it('notifies the team members when only a team is chosen', async () => {
      db.whatsAppConversation.findFirst.mockResolvedValue(conversation)
      db.whatsAppTeamMember.findMany.mockResolvedValue([
        { userId: 'u1' },
        { userId: 'u2' },
      ])
      await executeAutomationAction(
        node({ type: 'handoff-to-human', teamId: 'team-1' }),
        ctx(),
      )
      expect(emitNotification).toHaveBeenCalledWith(
        expect.objectContaining({ recipients: ['u1', 'u2'] }),
      )
    })
  })

  describe('create-opportunity', () => {
    const opportunityNode = node({
      type: 'create-opportunity',
      name: 'Plano de {{trigger.record.name}}',
    })

    beforeEach(() => {
      vi.mocked(CrmPipelineService.resolveDefaultStage).mockResolvedValue(
        ok({ pipelineId: 'pipe-1', stageId: 'stage-1' }) as never,
      )
      db.crmOpportunity.count.mockResolvedValue(0)
      db.crmOpportunity.create.mockResolvedValue({ id: 'opp-1', name: 'Plano' })
    })

    it('routes the owner by the workspace rules and notifies them', async () => {
      db.crmOpportunity.findFirst.mockResolvedValue(null)
      const routed = { ownerId: 'rr-1', strategy: 'ROUND_ROBIN' }
      vi.mocked(CrmOpportunityOwnerService.routeForCreate).mockResolvedValue(
        routed as never,
      )

      const result = await executeAutomationAction(opportunityNode, ctx())

      expect(db.crmOpportunity.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          ownerId: 'rr-1',
          leadId: 'lead-1',
          source: 'workflow:run-1:n1',
          pipelineId: 'pipe-1',
        }),
      })
      expect(CrmOpportunityOwnerService.notifyRouted).toHaveBeenCalled()
      expect(result?.output).toMatchObject({ id: 'opp-1', ownerId: 'rr-1' })
    })

    it('uses the fixed owner without routing', async () => {
      db.crmOpportunity.findFirst.mockResolvedValue(null)
      vi.mocked(CrmOpportunityOwnerService.routeForCreate).mockResolvedValue(
        null,
      )
      await executeAutomationAction(
        node({ type: 'create-opportunity', name: 'X', ownerId: 'fixed-1' }),
        ctx(),
      )
      expect(db.crmOpportunity.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ ownerId: 'fixed-1' }),
      })
      expect(CrmOpportunityOwnerService.notifyRouted).not.toHaveBeenCalled()
    })

    it('does not open a second one for the same step', async () => {
      db.crmOpportunity.findFirst.mockResolvedValue({ id: 'opp-0' })
      const result = await executeAutomationAction(opportunityNode, ctx())
      expect(result?.output).toMatchObject({ already: true, id: 'opp-0' })
      expect(db.crmOpportunity.create).not.toHaveBeenCalled()
    })
  })

  describe('create-task', () => {
    const taskNode = node({
      type: 'create-task',
      title: 'Ligar para Ana',
      kind: 'FOLLOW_UP',
      dueIn: 2,
      dueUnit: 'days',
    })

    it('creates the follow-up for the lead owner with the due date', async () => {
      db.crmTask.findFirst.mockResolvedValue(null)
      db.crmTask.count.mockResolvedValue(3)
      db.crmTask.create.mockResolvedValue({ id: 't1', title: 'Ligar para Ana' })
      const before = Date.now()

      const result = await executeAutomationAction(taskNode, ctx())

      const data = db.crmTask.create.mock.calls[0][0].data
      expect(data).toMatchObject({
        kind: 'FOLLOW_UP',
        assigneeId: 'owner-1',
        leadId: 'lead-1',
        position: 3,
      })
      expect(data.body).toContain('[workflow:run-1:n1]')
      expect((data.dueDate as Date).getTime() - before).toBeGreaterThanOrEqual(
        2 * 24 * 60 * 60 * 1000 - 1000,
      )
      expect(result?.output).toMatchObject({ id: 't1', kind: 'FOLLOW_UP' })
    })

    it('does not create the same task twice', async () => {
      db.crmTask.findFirst.mockResolvedValue({ id: 't0' })
      const result = await executeAutomationAction(taskNode, ctx())
      expect(result?.output).toMatchObject({ already: true })
      expect(db.crmTask.create).not.toHaveBeenCalled()
    })

    it('skips an empty title', async () => {
      const result = await executeAutomationAction(
        node({
          type: 'create-task',
          title: '',
          kind: 'TASK',
          dueIn: 1,
          dueUnit: 'days',
        }),
        ctx(),
      )
      expect(result?.output).toMatchObject({ reason: 'no-title' })
    })
  })

  describe('notify', () => {
    it('notifies the lead owner with an idempotency key', async () => {
      vi.mocked(emitNotification).mockResolvedValue(1)
      const result = await executeAutomationAction(
        node({
          type: 'notify',
          audience: 'OWNER',
          title: 'Olhe',
          body: 'Lead quente',
        }),
        ctx(),
      )
      expect(emitNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          recipients: ['owner-1'],
          kind: 'CRM_WORKFLOW_NOTICE',
          dedupeKey: 'wf-notify:run-1:n1',
        }),
      )
      expect(result?.output).toMatchObject({ notified: 1 })
    })

    it('skips when there is nobody to notify', async () => {
      vi.mocked(CrmLeadRepository.findById).mockResolvedValue(
        ok(lead({ ownerId: null })) as never,
      )
      const result = await executeAutomationAction(
        node({ type: 'notify', audience: 'OWNER', title: 'a', body: 'b' }),
        ctx({
          scope: {
            trigger: {
              payload: { entityType: 'lead' },
              record: { id: 'lead-1' },
            },
            steps: {},
          },
        }),
      )
      expect(result?.output).toMatchObject({ reason: 'no-recipient' })
      expect(emitNotification).not.toHaveBeenCalled()
    })

    it('notifies a team through its members', async () => {
      db.whatsAppTeamMember.findMany.mockResolvedValue([{ userId: 'u1' }])
      await executeAutomationAction(
        node({
          type: 'notify',
          audience: 'TEAM',
          teamId: 't',
          title: 'a',
          body: 'b',
        }),
        ctx(),
      )
      expect(emitNotification).toHaveBeenCalledWith(
        expect.objectContaining({ recipients: ['u1'] }),
      )
    })
  })

  describe('end-automation', () => {
    it('stops the run with the outcome label', async () => {
      const result = await executeAutomationAction(
        node({ type: 'end-automation', outcome: 'Cliente respondeu' }),
        ctx(),
      )
      expect(result?.end).toEqual({ outcome: 'Cliente respondeu' })
      expect(result?.output).toMatchObject({ ended: true })
    })
  })
})

void createId
