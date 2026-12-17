import { describe, expect, it, vi } from 'vitest'
import { createFakeSteelAgentPolicy } from '@/src/__tests__/factories/nov-ai-governance.factory'
import { createFakeSteelAgentWithRelations } from '@/src/__tests__/factories/steel-agent.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { steelAgentNotFound } from '@/src/errors/app-error'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/steel-agent.repository')
vi.mock('@/src/repositories/steel-agent-governance.repository')

import { SteelAgentRepository } from '@/src/repositories/steel-agent.repository'
import { SteelAgentPolicyRepository } from '@/src/repositories/steel-agent-governance.repository'
import { resolveChatAgent } from '../steel-agent-chat'

const agents = vi.mocked(SteelAgentRepository)
const policies = vi.mocked(SteelAgentPolicyRepository)

function setup(
  agent: Parameters<typeof createFakeSteelAgentWithRelations>[0],
  killed = false,
) {
  agents.findById.mockResolvedValue(
    ok(createFakeSteelAgentWithRelations({ id: 'a1', mode: 'CHAT', ...agent })),
  )
  policies.find.mockResolvedValue(
    ok(killed ? createFakeSteelAgentPolicy({ killedAt: new Date() }) : null),
  )
}

describe('resolveChatAgent()', () => {
  it('returns an active CHAT agent', async () => {
    setup({})
    expect(expectOk(await resolveChatAgent('ws1', 'a1')).id).toBe('a1')
    expect(agents.findById).toHaveBeenCalledWith('a1', 'ws1')
  })

  it('accepts a BOTH agent', async () => {
    setup({ mode: 'BOTH' })
    expectOk(await resolveChatAgent('ws1', 'a1'))
  })

  it('refuses an agent that only runs on triggers', async () => {
    setup({ mode: 'AUTONOMOUS' })
    expectErr(
      await resolveChatAgent('ws1', 'a1'),
      'STEEL_AGENT_CHAT_UNAVAILABLE',
    )
  })

  it('still chats with an agent whose autonomous runs are switched off', async () => {
    setup({ enabled: false })
    expect(expectOk(await resolveChatAgent('ws1', 'a1')).id).toBe('a1')
  })

  it('keeps refusing a switched-off agent that has no chat mode', async () => {
    setup({ enabled: false, mode: 'AUTONOMOUS' })
    expectErr(
      await resolveChatAgent('ws1', 'a1'),
      'STEEL_AGENT_CHAT_UNAVAILABLE',
    )
  })

  it('respects the workspace kill switch', async () => {
    setup({}, true)
    expectErr(await resolveChatAgent('ws1', 'a1'), 'STEEL_AGENTS_PAUSED')
  })

  it('answers not found for an agent of another workspace', async () => {
    agents.findById.mockResolvedValue(err(steelAgentNotFound()))
    expectErr(await resolveChatAgent('ws1', 'x'), 'STEEL_AGENT_NOT_FOUND')
  })
})
