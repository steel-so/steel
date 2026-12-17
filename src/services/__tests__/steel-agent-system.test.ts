import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeSteelAgentWithRelations } from '@/src/__tests__/factories/steel-agent.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/steel-agent.repository')

import { SteelAgentRepository } from '@/src/repositories/steel-agent.repository'
import { ensureSystemAgent } from '../steel-agent-system'

const agents = vi.mocked(SteelAgentRepository)

const SYSTEM = createFakeSteelAgentWithRelations({
  id: 'sys1',
  workspaceId: 'ws1',
  systemKey: 'steel-ai',
  mode: 'CHAT',
})

beforeEach(() => {
  vi.resetAllMocks()
})

describe('ensureSystemAgent()', () => {
  it('should return the existing agent without creating another', async () => {
    agents.findSystem.mockResolvedValue(ok(SYSTEM))

    expect(expectOk(await ensureSystemAgent('ws1')).id).toBe('sys1')
    expect(agents.findSystem).toHaveBeenCalledWith('ws1', 'steel-ai')
    expect(agents.createSystem).not.toHaveBeenCalled()
  })

  it('should create it once, scoped to the workspace, when missing', async () => {
    agents.findSystem
      .mockResolvedValueOnce(ok(null))
      .mockResolvedValueOnce(ok(SYSTEM))
    agents.createSystem.mockResolvedValue(ok({ created: true }))

    expect(expectOk(await ensureSystemAgent('ws1')).id).toBe('sys1')
    expect(agents.createSystem).toHaveBeenCalledTimes(1)
    expect(agents.createSystem).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws1',
        systemKey: 'steel-ai',
        name: 'Steel AI',
      }),
    )
  })

  it('should re-read the winner when a concurrent request created it', async () => {
    agents.findSystem
      .mockResolvedValueOnce(ok(null))
      .mockResolvedValueOnce(ok(SYSTEM))
    agents.createSystem.mockResolvedValue(ok({ created: false }))

    expect(expectOk(await ensureSystemAgent('ws1')).id).toBe('sys1')
    expect(agents.findSystem).toHaveBeenCalledTimes(2)
  })

  it('should fail with not found when the agent vanished after the insert', async () => {
    agents.findSystem.mockResolvedValue(ok(null))
    agents.createSystem.mockResolvedValue(ok({ created: false }))

    expectErr(await ensureSystemAgent('ws1'), 'STEEL_AGENT_NOT_FOUND')
  })

  it('should propagate repository errors', async () => {
    agents.findSystem.mockResolvedValue(err(databaseError('x')))
    expectErr(await ensureSystemAgent('ws1'), 'DATABASE_ERROR')

    agents.findSystem.mockResolvedValue(ok(null))
    agents.createSystem.mockResolvedValue(err(databaseError('x')))
    expectErr(await ensureSystemAgent('ws1'), 'DATABASE_ERROR')
  })

  it('should keep one system agent per workspace', async () => {
    agents.findSystem.mockImplementation(async (workspaceId) =>
      ok(
        createFakeSteelAgentWithRelations({
          workspaceId,
          systemKey: 'steel-ai',
        }),
      ),
    )

    const a = expectOk(await ensureSystemAgent('ws1'))
    const b = expectOk(await ensureSystemAgent('ws2'))
    expect(a.workspaceId).toBe('ws1')
    expect(b.workspaceId).toBe('ws2')
  })
})
