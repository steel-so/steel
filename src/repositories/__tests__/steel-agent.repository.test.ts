import { describe, expect, it } from 'vitest'
import {
  seedSteelAgent,
  seedSteelAgentRun,
} from '@/src/__tests__/factories/steel-agent.factory'
import { seedAiPendingAction } from '@/src/__tests__/factories/steel-ai.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import {
  SteelAgentRepository,
  SteelAgentRunRepository,
  SteelAgentRunStepRepository,
} from '../steel-agent.repository'

async function context() {
  const [workspace, owner] = await Promise.all([seedWorkspace(), seedUser()])
  return { workspace, owner }
}

const fields = (ownerId: string) => ({
  name: 'Triagem',
  description: null,
  instructions: 'Classifique.',
  triggerType: 'SCHEDULE' as const,
  cron: '0 9 * * *',
  timezone: 'America/Sao_Paulo',
  eventKey: null,
  enabled: true,
  ownerId,
  maxToolRounds: 8,
  monthlyRunCap: null,
  nextRunAt: null,
})

describe('SteelAgentRunRepository — lease (ADR 0096)', () => {
  const NOW = new Date()
  const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000)

  async function seedRun(
    data: Parameters<typeof prisma.steelAgentRun.update>[0]['data'],
  ) {
    const { workspace, owner } = await context()
    const agent = await seedSteelAgent({
      workspaceId: workspace.id,
      ownerId: owner.id,
    })
    const run = await seedSteelAgentRun({
      workspaceId: workspace.id,
      agentId: agent.id,
      status: 'RUNNING',
    })
    return prisma.steelAgentRun.update({ where: { id: run.id }, data })
  }

  it('should let one worker take an abandoned run and shut the old one out', async () => {
    const run = await seedRun({ leaseToken: 'dead', leaseUntil: ago(1) })
    const take = async (leaseToken: string) =>
      expectOk(
        await SteelAgentRunRepository.takeOver(run.id, NOW, {
          leaseToken,
          leaseUntil: new Date(NOW.getTime() + 60_000),
        }),
      )
    expect(await take('new')).toBe(true)
    expect(await take('late')).toBe(false)

    const save = async (token: string) =>
      expectOk(
        await SteelAgentRunRepository.keepLease(run.id, token, {
          leaseUntil: new Date(NOW.getTime() + 90_000),
          state: { round: 1 },
        }),
      )
    expect(await save('dead')).toBe(false)
    expect(await save('new')).toBe(true)
  })

  it('should list only the runs nobody is moving', async () => {
    const dead = await seedRun({ leaseToken: 'a', leaseUntil: ago(3) })
    await seedRun({ leaseToken: 'b', leaseUntil: ago(-1) })
    await seedRun({ leaseUntil: ago(3), parentRunId: 'parent' })
    const orphan = await seedRun({ leaseUntil: ago(20), parentRunId: 'parent' })
    const lost = await seedRun({ status: 'QUEUED', createdAt: ago(10) })
    await seedRun({ status: 'QUEUED', createdAt: ago(600) })
    await seedRun({ status: 'QUEUED', createdAt: NOW })

    const decided = await seedRun({ status: 'WAITING_APPROVAL' })
    const undecided = await seedRun({ status: 'WAITING_APPROVAL' })
    for (const [run, status] of [
      [decided, 'EXECUTED'],
      [undecided, 'PENDING'],
    ] as const) {
      await seedAiPendingAction(run.workspaceId, { agentRunId: run.id, status })
    }
    await prisma.$executeRaw`UPDATE steel_agent_runs SET updated_at = ${ago(5)} WHERE status = 'WAITING_APPROVAL'`

    const stuck = expectOk(await SteelAgentRunRepository.listStuck(NOW))
    expect(new Set(stuck)).toEqual(
      new Set([dead.id, orphan.id, lost.id, decided.id]),
    )
  })
})

describe('SteelAgentRepository', () => {
  it('should create with tools and read back with owner and last run', async () => {
    const { workspace, owner } = await context()
    const created = expectOk(
      await SteelAgentRepository.create({
        ...fields(owner.id),
        workspaceId: workspace.id,
        createdById: owner.id,
        tools: [
          { toolName: 'sd_list_tickets', mode: 'AUTO' },
          { toolName: 'crm_create_task', mode: 'APPROVAL' },
        ],
      }),
    )
    expect(created.tools.map((t) => t.toolName)).toEqual([
      'crm_create_task',
      'sd_list_tickets',
    ])
    expect(created.owner?.id).toBe(owner.id)
    expect(created.runs).toEqual([])

    await seedSteelAgentRun({
      workspaceId: workspace.id,
      agentId: created.id,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
    })
    const latest = await seedSteelAgentRun({
      workspaceId: workspace.id,
      agentId: created.id,
      status: 'SUCCEEDED',
    })
    const found = expectOk(
      await SteelAgentRepository.findById(created.id, workspace.id),
    )
    expect(found.runs.map((r) => r.id)).toEqual([latest.id])

    const list = expectOk(
      await SteelAgentRepository.listByWorkspace(workspace.id),
    )
    expect(list.map((a) => a.id)).toEqual([created.id])
  })

  it('should only accept the agent the owner read, and drop pending ones from the triggers', async () => {
    const { workspace, owner } = await context()
    const other = await seedUser()
    const agent = await seedSteelAgent({
      workspaceId: workspace.id,
      ownerId: owner.id,
      triggerType: 'SCHEDULE',
      cron: '0 9 * * *',
      ownerAcceptedAt: null,
    })
    const scheduled = async () =>
      expectOk(await SteelAgentRepository.listScheduled()).map((a) => a.id)
    const accept = async (userId: string, seenAt: Date) =>
      expectOk(
        await SteelAgentRepository.acceptOwnership(agent.id, userId, seenAt),
      )

    expect(await scheduled()).toEqual([])
    expect(await accept(owner.id, new Date(0))).toBe(false)
    expect(await accept(other.id, agent.updatedAt)).toBe(false)
    expect(await accept(owner.id, agent.updatedAt)).toBe(true)
    expect(await scheduled()).toEqual([agent.id])

    const withdraw = async () =>
      expectOk(await SteelAgentRepository.withdrawOwnerConsent(agent.id))
    expect(await withdraw()).toBe(true)
    expect(await withdraw()).toBe(false)
    expect(await scheduled()).toEqual([])
  })

  it('should leave the system agent out of the list unless asked', async () => {
    const { workspace, owner } = await context()
    const custom = await seedSteelAgent({
      workspaceId: workspace.id,
      ownerId: owner.id,
    })
    const system = await seedSteelAgent({
      workspaceId: workspace.id,
      ownerId: owner.id,
      systemKey: 'steel-ai',
    })

    const managed = expectOk(
      await SteelAgentRepository.listByWorkspace(workspace.id),
    )
    expect(managed.map((a) => a.id)).toEqual([custom.id])

    const withSystem = expectOk(
      await SteelAgentRepository.listByWorkspace(workspace.id, true),
    )
    expect(withSystem.map((a) => a.id).sort()).toEqual(
      [custom.id, system.id].sort(),
    )
  })

  it('should scope findById to the workspace', async () => {
    const { workspace, owner } = await context()
    const other = await seedWorkspace()
    const agent = await seedSteelAgent({
      workspaceId: workspace.id,
      ownerId: owner.id,
    })
    expectErr(
      await SteelAgentRepository.findById(agent.id, other.id),
      'STEEL_AGENT_NOT_FOUND',
    )
  })

  it('should update fields and replace tools only when given', async () => {
    const { workspace, owner } = await context()
    const agent = await seedSteelAgent({
      workspaceId: workspace.id,
      ownerId: owner.id,
      tools: [{ toolName: 'sd_list_tickets', mode: 'AUTO' }],
    })
    const renamed = expectOk(
      await SteelAgentRepository.update(agent.id, { name: 'Novo' }),
    )
    expect(renamed.name).toBe('Novo')
    expect(renamed.tools).toHaveLength(1)

    const replaced = expectOk(
      await SteelAgentRepository.update(agent.id, {}, [
        { toolName: 'crm_create_task', mode: 'APPROVAL' },
      ]),
    )
    expect(replaced.tools.map((t) => t.toolName)).toEqual(['crm_create_task'])

    const cleared = expectOk(
      await SteelAgentRepository.update(agent.id, {}, []),
    )
    expect(cleared.tools).toEqual([])
  })

  it('should list scheduled and event agents', async () => {
    const { workspace, owner } = await context()
    const cron = await seedSteelAgent({
      workspaceId: workspace.id,
      ownerId: owner.id,
      triggerType: 'SCHEDULE',
      cron: '0 9 * * *',
    })
    await seedSteelAgent({
      workspaceId: workspace.id,
      triggerType: 'SCHEDULE',
      cron: '0 9 * * *',
      enabled: false,
    })
    const event = await seedSteelAgent({
      workspaceId: workspace.id,
      triggerType: 'EVENT',
      eventKey: 'sd.ticket.created',
    })
    await seedSteelAgent({
      workspaceId: workspace.id,
      triggerType: 'EVENT',
      eventKey: 'crm.lead.created',
    })

    expect(
      expectOk(await SteelAgentRepository.listScheduled()).map((a) => a.id),
    ).toEqual([cron.id])
    expect(
      expectOk(
        await SteelAgentRepository.listByEvent(
          workspace.id,
          'sd.ticket.created',
        ),
      ).map((a) => a.id),
    ).toEqual([event.id])
  })

  it('should let only one tick claim an occurrence', async () => {
    const { workspace } = await context()
    const agent = await seedSteelAgent({ workspaceId: workspace.id })
    const occurrence = new Date('2026-10-06T12:00:00.000Z')
    const next = new Date('2026-10-07T12:00:00.000Z')
    const [a, b] = await Promise.all([
      SteelAgentRepository.claimOccurrence(agent.id, occurrence, next),
      SteelAgentRepository.claimOccurrence(agent.id, occurrence, next),
    ])
    expect([expectOk(a), expectOk(b)].filter(Boolean)).toHaveLength(1)
    const row = await prisma.steelAgent.findUniqueOrThrow({
      where: { id: agent.id },
    })
    expect(row.lastRunAt).toEqual(occurrence)
    expect(row.nextRunAt).toEqual(next)
    expect(
      expectOk(
        await SteelAgentRepository.claimOccurrence(
          agent.id,
          new Date('2026-10-07T12:00:00.000Z'),
          null,
        ),
      ),
    ).toBe(true)
  })
})

describe('SteelAgentRunRepository', () => {
  it('should create, load for execution and list by agent', async () => {
    const { workspace, owner } = await context()
    const agent = await seedSteelAgent({
      workspaceId: workspace.id,
      ownerId: owner.id,
      tools: [{ toolName: 'sd_list_tickets', mode: 'AUTO' }],
    })
    const run = expectOk(
      await SteelAgentRunRepository.create({
        workspaceId: workspace.id,
        agentId: agent.id,
        triggerType: 'EVENT',
        triggerPayload: { ticketId: 't1' },
      }),
    )
    expect(run.status).toBe('QUEUED')

    const loaded = expectOk(
      await SteelAgentRunRepository.findForExecution(run.id),
    )
    expect(loaded.agent.tools).toHaveLength(1)
    expectErr(
      await SteelAgentRunRepository.findForExecution('missing'),
      'STEEL_AGENT_RUN_NOT_FOUND',
    )

    await seedSteelAgentRun({
      workspaceId: workspace.id,
      agentId: agent.id,
      status: 'FAILED',
    })
    expect(
      expectOk(
        await SteelAgentRunRepository.listByAgent(agent.id, { limit: 10 }),
      ),
    ).toHaveLength(2)
    expect(
      expectOk(
        await SteelAgentRunRepository.listByAgent(agent.id, {
          limit: 10,
          status: 'FAILED',
        }),
      ),
    ).toHaveLength(1)
  })

  it('should claim conditionally and update', async () => {
    const { workspace } = await context()
    const agent = await seedSteelAgent({ workspaceId: workspace.id })
    const run = await seedSteelAgentRun({
      workspaceId: workspace.id,
      agentId: agent.id,
    })
    expect(
      expectOk(
        await SteelAgentRunRepository.claim(run.id, ['QUEUED'], {
          status: 'RUNNING',
        }),
      ),
    ).toBe(true)
    expect(
      expectOk(
        await SteelAgentRunRepository.claim(run.id, ['QUEUED'], {
          status: 'RUNNING',
        }),
      ),
    ).toBe(false)
    const updated = expectOk(
      await SteelAgentRunRepository.update(run.id, {
        status: 'SUCCEEDED',
        inputTokens: { increment: 10 },
      }),
    )
    expect(updated.inputTokens).toBe(10)
  })

  it('should count runs of the period except SKIPPED', async () => {
    const { workspace } = await context()
    const agent = await seedSteelAgent({ workspaceId: workspace.id })
    await seedSteelAgentRun({ workspaceId: workspace.id, agentId: agent.id })
    await seedSteelAgentRun({
      workspaceId: workspace.id,
      agentId: agent.id,
      status: 'SKIPPED',
    })
    await seedSteelAgentRun({
      workspaceId: workspace.id,
      agentId: agent.id,
      createdAt: new Date('2020-01-01T00:00:00.000Z'),
    })
    expect(
      expectOk(
        await SteelAgentRunRepository.countSince(
          agent.id,
          new Date('2026-01-01T00:00:00.000Z'),
        ),
      ),
    ).toBe(1)
  })

  it('should leave test runs out of the cap and of the last run', async () => {
    const { workspace } = await context()
    const agent = await seedSteelAgent({ workspaceId: workspace.id })
    const real = await seedSteelAgentRun({
      workspaceId: workspace.id,
      agentId: agent.id,
      createdAt: new Date('2026-05-01T00:00:00.000Z'),
    })
    const test = expectOk(
      await SteelAgentRunRepository.create({
        workspaceId: workspace.id,
        agentId: agent.id,
        triggerType: 'MANUAL',
        isTest: true,
      }),
    )
    expect(test.isTest).toBe(true)
    expect(
      expectOk(
        await SteelAgentRunRepository.countSince(
          agent.id,
          new Date('2026-01-01T00:00:00.000Z'),
        ),
      ),
    ).toBe(1)
    const loaded = expectOk(
      await SteelAgentRepository.findById(agent.id, workspace.id),
    )
    expect(loaded.runs.map((run) => run.id)).toEqual([real.id])
    expect(loaded.lastRunAt).toBeNull()
  })

  it('should return the detail with steps and actions, scoped to the workspace', async () => {
    const { workspace } = await context()
    const other = await seedWorkspace()
    const agent = await seedSteelAgent({ workspaceId: workspace.id })
    const run = await seedSteelAgentRun({
      workspaceId: workspace.id,
      agentId: agent.id,
    })
    const action = await seedAiPendingAction(workspace.id, {
      agentRunId: run.id,
    })
    expectOk(
      await SteelAgentRunStepRepository.create({
        runId: run.id,
        kind: 'APPROVAL',
        status: 'PENDING',
        pendingActionId: action.id,
        toolName: 'crm_create_task',
      }),
    )
    await SteelAgentRunStepRepository.create({
      runId: run.id,
      kind: 'MODEL',
      status: 'OK',
      output: { text: 'oi' },
    })

    const detail = expectOk(
      await SteelAgentRunRepository.findDetail(run.id, workspace.id),
    )
    expect(detail.agent.id).toBe(agent.id)
    expect(detail.steps).toHaveLength(2)
    expect(detail.pendingActions.map((a) => a.id)).toEqual([action.id])
    expectErr(
      await SteelAgentRunRepository.findDetail(run.id, other.id),
      'STEEL_AGENT_RUN_NOT_FOUND',
    )

    expect(
      expectOk(await SteelAgentRunRepository.listActions(run.id)),
    ).toHaveLength(1)
    expect(
      expectOk(
        await SteelAgentRunStepRepository.updateByPendingAction(action.id, {
          status: 'APPROVED',
          output: { summary: 'ok' },
        }),
      ),
    ).toBe(1)
  })

  it('should list overdue agent actions only', async () => {
    const { workspace } = await context()
    const agent = await seedSteelAgent({ workspaceId: workspace.id })
    const run = await seedSteelAgentRun({
      workspaceId: workspace.id,
      agentId: agent.id,
    })
    const overdue = await seedAiPendingAction(workspace.id, {
      agentRunId: run.id,
      expiresAt: new Date(Date.now() - 1_000),
    })
    await seedAiPendingAction(workspace.id, { agentRunId: run.id })
    await seedAiPendingAction(workspace.id, {
      expiresAt: new Date(Date.now() - 1_000),
    })
    expect(
      expectOk(
        await SteelAgentRunRepository.listOverdueActions(new Date()),
      ).map((a) => a.id),
    ).toEqual([overdue.id])
  })
})
