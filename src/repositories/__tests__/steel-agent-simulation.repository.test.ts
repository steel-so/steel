import { describe, expect, it } from 'vitest'
import { seedSimulation } from '@/src/__tests__/factories/nov-a3-persona-simulation.factory'
import { seedSteelAgent } from '@/src/__tests__/factories/steel-agent.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import {
  STALE_AFTER_MS,
  SteelAgentSimulationCaseRepository,
  SteelAgentSimulationRepository,
} from '../steel-agent-simulation.repository'

async function context() {
  const [workspace, owner] = await Promise.all([seedWorkspace(), seedUser()])
  const agent = await seedSteelAgent({
    workspaceId: workspace.id,
    ownerId: owner.id,
    tools: [{ toolName: 'sd_list_tickets', mode: 'AUTO' }],
  })
  return { workspace, owner, agent }
}

const caseInput = (label: string) => ({
  label,
  personaKey: null,
  persona: 'Cliente sem paciência',
  scenario: 'Internet fora',
  channel: 'WHATSAPP',
  openingMessage: 'Cadê minha internet?',
  criteria: ['Reconhece o problema'],
  maxTurns: 4,
})

describe('SteelAgentSimulationRepository', () => {
  it('should create the simulation with ordered cases', async () => {
    const { workspace, owner, agent } = await context()
    const created = expectOk(
      await SteelAgentSimulationRepository.create({
        workspaceId: workspace.id,
        agentId: agent.id,
        name: 'Antes de ativar',
        startedById: owner.id,
        passScore: 80,
        cases: [caseInput('A'), caseInput('B')],
      }),
    )
    expect(created).toMatchObject({
      status: 'QUEUED',
      totalCases: 2,
      passScore: 80,
    })
    expect(created.cases.map((c) => [c.position, c.label])).toEqual([
      [0, 'A'],
      [1, 'B'],
    ])
    expect(created.cases[0].criteria).toEqual(['Reconhece o problema'])
  })

  it('should return the scenarios of the latest person-started simulation, never a gate run', async () => {
    const { workspace, owner, agent } = await context()
    expect(
      expectOk(
        await SteelAgentSimulationRepository.latestScenarioSet(agent.id),
      ),
    ).toBeNull()

    expectOk(
      await SteelAgentSimulationRepository.create({
        workspaceId: workspace.id,
        agentId: agent.id,
        name: 'Antiga',
        startedById: owner.id,
        passScore: 60,
        cases: [caseInput('Velha')],
      }),
    )
    const latest = expectOk(
      await SteelAgentSimulationRepository.create({
        workspaceId: workspace.id,
        agentId: agent.id,
        name: 'Recente',
        startedById: owner.id,
        passScore: 85,
        cases: [caseInput('B1'), caseInput('B2')],
      }),
    )
    expectOk(
      await SteelAgentSimulationRepository.create({
        workspaceId: workspace.id,
        agentId: agent.id,
        name: 'Trava',
        startedById: null,
        passScore: 85,
        cases: [caseInput('Gate')],
        agentVersionId: 'v-gate',
      }),
    )
    // Same millisecond-safe ordering: make the intended one clearly newest.
    await prisma.steelAgentSimulation.update({
      where: { id: latest.id },
      data: { createdAt: new Date(Date.now() + 60_000) },
    })

    const set = expectOk(
      await SteelAgentSimulationRepository.latestScenarioSet(agent.id),
    )
    expect(set?.passScore).toBe(85)
    expect(set?.cases.map((c) => c.label)).toEqual(['B1', 'B2'])
    expect(set?.cases[0]).toMatchObject({
      criteria: ['Reconhece o problema'],
      maxTurns: 4,
      channel: 'WHATSAPP',
    })
  })

  it('should find the detail scoped by workspace', async () => {
    const { workspace, agent } = await context()
    const seeded = await seedSimulation({
      workspaceId: workspace.id,
      agentId: agent.id,
      cases: [{ label: 'B' }, { label: 'A' }],
    })
    const detail = expectOk(
      await SteelAgentSimulationRepository.findDetail(seeded.id, workspace.id),
    )
    expect(detail.agent.id).toBe(agent.id)
    expect(detail.cases.map((c) => c.label)).toEqual(['B', 'A'])

    expectErr(
      await SteelAgentSimulationRepository.findDetail(seeded.id, 'other-ws'),
      'STEEL_AGENT_SIMULATION_NOT_FOUND',
    )
  })

  it('should detect an active simulation, ignoring finished and stale ones', async () => {
    const { workspace, agent } = await context()
    expect(
      expectOk(await SteelAgentSimulationRepository.hasActive(agent.id)),
    ).toBe(false)

    await seedSimulation({
      workspaceId: workspace.id,
      agentId: agent.id,
      status: 'COMPLETED',
    })
    expect(
      expectOk(await SteelAgentSimulationRepository.hasActive(agent.id)),
    ).toBe(false)

    await seedSimulation({
      workspaceId: workspace.id,
      agentId: agent.id,
      status: 'RUNNING',
      updatedAt: new Date(Date.now() - STALE_AFTER_MS - 60_000),
    })
    expect(
      expectOk(await SteelAgentSimulationRepository.hasActive(agent.id)),
    ).toBe(false)

    await seedSimulation({
      workspaceId: workspace.id,
      agentId: agent.id,
      status: 'QUEUED',
    })
    expect(
      expectOk(await SteelAgentSimulationRepository.hasActive(agent.id)),
    ).toBe(true)
  })

  it('should let only one caller claim a queued simulation', async () => {
    const { workspace, agent } = await context()
    const seeded = await seedSimulation({
      workspaceId: workspace.id,
      agentId: agent.id,
    })
    expect(
      expectOk(
        await SteelAgentSimulationRepository.claim(seeded.id, ['QUEUED'], {
          status: 'RUNNING',
        }),
      ),
    ).toBe(true)
    expect(
      expectOk(
        await SteelAgentSimulationRepository.claim(seeded.id, ['QUEUED'], {
          status: 'RUNNING',
        }),
      ),
    ).toBe(false)
  })
})

describe('SteelAgentSimulationCaseRepository', () => {
  it('should fail only the unfinished cases', async () => {
    const { workspace, agent } = await context()
    const seeded = await seedSimulation({
      workspaceId: workspace.id,
      agentId: agent.id,
      cases: [{ status: 'QUEUED' }, { status: 'RUNNING' }, { status: 'DONE' }],
    })
    expect(
      expectOk(
        await SteelAgentSimulationCaseRepository.failUnfinished(
          seeded.id,
          'sem cota',
        ),
      ),
    ).toBe(2)
    const rows = await prisma.steelAgentSimulationCase.findMany({
      where: { simulationId: seeded.id },
      orderBy: { position: 'asc' },
    })
    expect(rows.map((r) => r.status)).toEqual(['FAILED', 'FAILED', 'DONE'])
    expect(rows[0].error).toBe('sem cota')
  })
})
