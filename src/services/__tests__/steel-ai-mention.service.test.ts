import type { SteelAgentRun } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { createFakeSteelAgentPolicy } from '@/src/__tests__/factories/nov-ai-governance.factory'
import {
  createFakeSteelAgentRunWithAgent,
  createFakeSteelAgentWithRelations,
} from '@/src/__tests__/factories/steel-agent.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'
import { MENTION_CHAIN_MAX_TOKENS } from '@/src/lib/steel-agents/mention'

vi.mock('@/src/repositories/steel-agent.repository')
vi.mock('@/src/repositories/steel-agent-governance.repository')
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('../authz', () => ({ assertMember: vi.fn() }))
vi.mock('../steel-agent-runner', () => ({ executeSteelAgentRun: vi.fn() }))

import { auditMutation } from '@/lib/axiom/audit'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import {
  SteelAgentDelegateRepository,
  SteelAgentRepository,
  SteelAgentRunRepository,
} from '@/src/repositories/steel-agent.repository'
import { SteelAgentPolicyRepository } from '@/src/repositories/steel-agent-governance.repository'
import { assertMember } from '../authz'
import { executeSteelAgentRun } from '../steel-agent-runner'
import { SteelAiMentionService } from '../steel-ai-mention.service'

const agents = vi.mocked(SteelAgentRepository)
const runs = vi.mocked(SteelAgentRunRepository)
const delegates = vi.mocked(SteelAgentDelegateRepository)
const policies = vi.mocked(SteelAgentPolicyRepository)

const MEMBER = {
  role: 'MEMBER' as const,
  isPrivileged: false,
  permissions: null,
}
const ADMIN = { role: 'ADMIN' as const, isPrivileged: true, permissions: null }

function agentRow(
  overrides: Parameters<typeof createFakeSteelAgentWithRelations>[0] = {},
) {
  return createFakeSteelAgentWithRelations({
    id: 'a2',
    name: 'Financeiro',
    mode: 'BOTH',
    ownerId: 'u1',
    ...overrides,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(assertMember).mockResolvedValue(ok(MEMBER))
  policies.find.mockResolvedValue(ok(null))
  agents.findById.mockResolvedValue(ok(agentRow()))
  vi.mocked(MembershipRepository.findByUserAndWorkspace).mockResolvedValue(
    ok(createFakeMembership()),
  )
})

describe('SteelAiMentionService.resolve()', () => {
  it('returns nothing without mentions and checks nothing', async () => {
    expect(
      expectOk(await SteelAiMentionService.resolve('u1', 'ws1', 'a1', [])),
    ).toEqual([])
    expect(assertMember).not.toHaveBeenCalled()
  })

  it('resolves the agent from the workspace, with its saved name', async () => {
    const targets = expectOk(
      await SteelAiMentionService.resolve('u1', 'ws1', 'a1', [
        { agentId: 'a2' },
        { agentId: 'a2' },
      ]),
    )
    expect(targets).toHaveLength(1)
    expect(targets[0].ref).toEqual({ agentId: 'a2', name: 'Financeiro' })
    expect(agents.findById).toHaveBeenCalledWith('a2', 'ws1')
    expect(assertMember).toHaveBeenCalledWith('u1', 'ws1', {
      resource: 'steel-agents',
      action: 'VIEW',
    })
  })

  it('refuses (403) a member mentioning an agent of someone else', async () => {
    agents.findById.mockResolvedValue(ok(agentRow({ ownerId: 'other' })))
    const error = expectErr(
      await SteelAiMentionService.resolve('u1', 'ws1', 'a1', [
        { agentId: 'a2' },
      ]),
      'FORBIDDEN',
    )
    expect(error.message).toContain('Financeiro')
  })

  it('allows the owner and a manager to mention', async () => {
    expectOk(
      await SteelAiMentionService.resolve('u1', 'ws1', 'a1', [
        { agentId: 'a2' },
      ]),
    )
    agents.findById.mockResolvedValue(ok(agentRow({ ownerId: 'other' })))
    vi.mocked(assertMember).mockResolvedValue(ok(ADMIN))
    expectOk(
      await SteelAiMentionService.resolve('u1', 'ws1', 'a1', [
        { agentId: 'a2' },
      ]),
    )
  })

  it('refuses an agent whose owner is no longer a member', async () => {
    vi.mocked(MembershipRepository.findByUserAndWorkspace).mockResolvedValue(
      ok(null),
    )
    const error = expectErr(
      await SteelAiMentionService.resolve('u1', 'ws1', 'a1', [
        { agentId: 'a2' },
      ]),
      'VALIDATION_ERROR',
    )
    expect(error.message).toContain('não é mais membro')
  })

  it('refuses a person who may not use agents', async () => {
    vi.mocked(assertMember).mockResolvedValue(err(forbidden()))
    expectErr(
      await SteelAiMentionService.resolve('u1', 'ws1', 'a1', [
        { agentId: 'a2' },
      ]),
      'FORBIDDEN',
    )
  })

  it('refuses everything while the emergency stop is on', async () => {
    policies.find.mockResolvedValue(
      ok(createFakeSteelAgentPolicy({ killedAt: new Date() })),
    )
    expectErr(
      await SteelAiMentionService.resolve('u1', 'ws1', 'a1', [
        { agentId: 'a2' },
      ]),
      'STEEL_AGENTS_PAUSED',
    )
    expect(agents.findById).not.toHaveBeenCalled()
  })

  it('refuses a paused agent, the system agent and the chat agent itself', async () => {
    agents.findById.mockResolvedValue(ok(agentRow({ enabled: false })))
    expectErr(
      await SteelAiMentionService.resolve('u1', 'ws1', 'a1', [
        { agentId: 'a2' },
      ]),
      'VALIDATION_ERROR',
    )
    agents.findById.mockResolvedValue(ok(agentRow({ systemKey: 'steel-ai' })))
    expectErr(
      await SteelAiMentionService.resolve('u1', 'ws1', 'a1', [
        { agentId: 'a2' },
      ]),
      'VALIDATION_ERROR',
    )
    agents.findById.mockResolvedValue(ok(agentRow()))
    expectErr(
      await SteelAiMentionService.resolve('u1', 'ws1', 'a2', [
        { agentId: 'a2' },
      ]),
      'VALIDATION_ERROR',
    )
  })

  it('passes along an agent that is not in the workspace', async () => {
    agents.findById.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAiMentionService.resolve('u1', 'ws1', 'a1', [
        { agentId: 'zz' },
      ]),
      'DATABASE_ERROR',
    )
  })

  it('refuses more than three agents', async () => {
    const ids = ['a2', 'a3', 'a4', 'a5'].map((agentId) => ({ agentId }))
    expectErr(
      await SteelAiMentionService.resolve('u1', 'ws1', 'a1', ids),
      'VALIDATION_ERROR',
    )
  })
})

describe('SteelAiMentionService.ask()', () => {
  const target = {
    id: 'a2',
    name: 'Financeiro',
    description: null,
    ref: { agentId: 'a2', name: 'Financeiro' },
  }
  const base = {
    actorId: 'u1',
    workspaceId: 'ws1',
    conversationId: 'c1',
    caller: { id: 'a1', name: 'Vendas' },
    targets: [target],
    args: { agentId: 'a2', task: 'Cobrar a fatura 42' },
    isTest: false,
    chatMode: 'AGENT' as const,
    asked: [] as string[],
    spentTokens: 0,
    externalSources: [] as string[],
  }

  function child(overrides: Partial<SteelAgentRun> = {}) {
    return createFakeSteelAgentRunWithAgent(
      {
        id: 'child1',
        status: 'SUCCEEDED',
        summary: 'Fatura cobrada.',
        inputTokens: 300,
        outputTokens: 50,
        ...overrides,
      },
      { id: 'a2' },
    )
  }

  beforeEach(() => {
    runs.create.mockResolvedValue(ok(child() as never))
    runs.findForExecution.mockResolvedValue(ok(child()))
    delegates.descendantTokens.mockResolvedValue(ok(100))
    vi.mocked(executeSteelAgentRun).mockResolvedValue(ok('succeeded'))
  })

  it('runs the mentioned agent as a depth-1 child run and reports back', async () => {
    const out = await SteelAiMentionService.ask(base)
    expect(out.ok).toBe(true)
    expect(out.tokens).toBe(450)
    expect(out.content).toContain('Fatura cobrada.')
    expect(runs.create).toHaveBeenCalledWith(
      expect.objectContaining({
        agentId: 'a2',
        triggerType: 'MANUAL',
        startedById: 'u1',
        isTest: false,
        depth: 1,
        triggerPayload: expect.objectContaining({
          maxDepth: 2,
          tokenBudget: MENTION_CHAIN_MAX_TOKENS,
          deadlineAt: expect.any(Number),
          delegatedBy: expect.objectContaining({
            agentId: 'a1',
            via: 'mention',
          }),
        }),
      }),
    )
    expect(executeSteelAgentRun).toHaveBeenCalledWith('child1', undefined)
  })

  it('hands the child what the chat had read and marks its answer', async () => {
    const clean = await SteelAiMentionService.ask(base)
    expect(JSON.parse(clean.content).origin).toBe('internal')

    runs.findForExecution.mockResolvedValue(
      ok(child({ externalSources: ['tool_result'] })),
    )
    const out = await SteelAiMentionService.ask({
      ...base,
      externalSources: ['attachment'],
    })

    expect(runs.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ externalSources: ['attachment'] }),
    )
    expect(JSON.parse(out.content).origin).toBe('external')
  })

  it('audits ids and numbers only, never the task or the answer', async () => {
    await SteelAiMentionService.ask(base)
    expect(auditMutation).toHaveBeenCalledTimes(1)
    const call = vi.mocked(auditMutation).mock.calls[0][0]
    expect(call).toMatchObject({
      entity: 'steel_agent_run',
      action: 'start',
      outcome: 'success',
      targetId: 'child1',
    })
    expect(JSON.stringify(call)).not.toContain('Cobrar a fatura')
    expect(JSON.stringify(call)).not.toContain('Fatura cobrada')
  })

  it('passes the rest of the budget to the child', async () => {
    await SteelAiMentionService.ask({ ...base, spentTokens: 50_000 })
    expect(runs.create).toHaveBeenCalledWith(
      expect.objectContaining({
        triggerPayload: expect.objectContaining({
          tokenBudget: MENTION_CHAIN_MAX_TOKENS - 50_000,
        }),
      }),
    )
  })

  it('refuses when the budget is spent, without starting a run', async () => {
    const out = await SteelAiMentionService.ask({
      ...base,
      spentTokens: MENTION_CHAIN_MAX_TOKENS,
    })
    expect(out.ok).toBe(false)
    expect(out.content).toContain('AI_MENTION_REFUSED')
    expect(runs.create).not.toHaveBeenCalled()
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failure', reason: 'BUDGET' }),
    )
  })

  it('refuses an agent that was not mentioned or was already asked', async () => {
    const other = await SteelAiMentionService.ask({
      ...base,
      args: { agentId: 'a9', task: 'x' },
    })
    expect(other.ok).toBe(false)
    const again = await SteelAiMentionService.ask({ ...base, asked: ['a2'] })
    expect(again.ok).toBe(false)
    expect(runs.create).not.toHaveBeenCalled()
  })

  it('refuses a cycle with the chat agent', async () => {
    const out = await SteelAiMentionService.ask({
      ...base,
      caller: { id: 'a2', name: 'Financeiro' },
    })
    expect(out.ok).toBe(false)
    expect(runs.create).not.toHaveBeenCalled()
  })

  it('turns a skipped run (paused, quota…) into an error for the model', async () => {
    runs.findForExecution.mockResolvedValue(
      ok(child({ status: 'SKIPPED', summary: 'O agente está pausado.' })),
    )
    const out = await SteelAiMentionService.ask(base)
    expect(out.ok).toBe(false)
    expect(out.content).toContain('O agente está pausado.')
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failure', reason: 'SKIPPED' }),
    )
  })

  it('reports a run waiting for approval as a partial success', async () => {
    runs.findForExecution.mockResolvedValue(
      ok(child({ status: 'WAITING_APPROVAL' })),
    )
    const out = await SteelAiMentionService.ask(base)
    expect(out.ok).toBe(true)
    expect(out.content).toContain('aguardam aprovação')
  })

  it('does not throw when the run cannot be created', async () => {
    runs.create.mockResolvedValue(err(databaseError('x')))
    const out = await SteelAiMentionService.ask(base)
    expect(out.ok).toBe(false)
    expect(executeSteelAgentRun).not.toHaveBeenCalled()
  })
})
