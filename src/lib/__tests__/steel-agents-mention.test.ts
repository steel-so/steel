import { describe, expect, it } from 'vitest'
import { MAX_DELEGATION_DEPTH } from '@/src/lib/steel-agents/delegation'
import {
  ASK_AGENT_TOOL_NAME,
  askAgentToolSpec,
  MENTION_CHAIN_MAX_TOKENS,
  MENTION_MAX_DEPTH,
  MENTION_REFUSAL_MESSAGE,
  mentionBlockReason,
  mentionForcesApproval,
  mentionPromptSection,
  mentionRefusal,
  mentionRootAgentId,
  mentionTriggerPayload,
  readChainDeadline,
  readChainLimits,
  readMentionPrincipal,
  readMentionsRaw,
  tokensLeftOf,
  uniqueMentionIds,
} from '@/src/lib/steel-agents/mention'

const targets = [
  { id: 'a2', name: 'Financeiro', description: 'Cobranças' },
  { id: 'a3', name: 'Suporte', description: null },
]

describe('mention helpers', () => {
  it('should limit the tool to the mentioned agents', () => {
    const spec = askAgentToolSpec(targets)
    expect(spec.name).toBe(ASK_AGENT_TOOL_NAME)
    expect(spec.description).toContain('Financeiro')
    const props = spec.parameters.properties as Record<
      string,
      { enum?: string[] }
    >
    expect(props.agentId.enum).toEqual(['a2', 'a3'])
  })

  it('should name the mentioned agents in the prompt, and only then', () => {
    expect(mentionPromptSection([])).toBe('')
    const section = mentionPromptSection(targets)
    expect(section).toContain('"Financeiro", "Suporte"')
    expect(section).toContain(ASK_AGENT_TOOL_NAME)
  })

  it('should refuse self, cycle, repeat and an empty budget, in that order', () => {
    const base = { chain: ['a1'], targetId: 'a2', asked: [], tokensLeft: 10 }
    expect(mentionRefusal(base)).toBeNull()
    expect(mentionRefusal({ ...base, targetId: 'a1' })).toBe('SELF')
    expect(mentionRefusal({ ...base, chain: ['a2', 'a1'] })).toBe('CYCLE')
    expect(mentionRefusal({ ...base, asked: ['a2'] })).toBe('ALREADY')
    expect(mentionRefusal({ ...base, tokensLeft: 0 })).toBe('BUDGET')
    for (const message of Object.values(MENTION_REFUSAL_MESSAGE)) {
      expect(message.length).toBeGreaterThan(10)
    }
  })

  it('should read the mentions saved in raw and ignore malformed ones', () => {
    expect(readMentionsRaw(null)).toEqual([])
    expect(readMentionsRaw({ mentions: 'x' })).toEqual([])
    expect(
      readMentionsRaw({
        mentions: [{ agentId: 'a2', name: 'Financeiro' }, { agentId: 1 }, null],
      }),
    ).toEqual([{ agentId: 'a2', name: 'Financeiro' }])
  })

  it('should keep distinct ids in order', () => {
    expect(uniqueMentionIds(['a', 'b', 'a'])).toEqual(['a', 'b'])
  })

  it('should read the chain limits with safe fallbacks', () => {
    expect(readChainLimits(null)).toEqual({
      maxDepth: MAX_DELEGATION_DEPTH,
      tokenBudget: null,
    })
    expect(readChainLimits({ maxDepth: 2, tokenBudget: 1500.9 })).toEqual({
      maxDepth: 2,
      tokenBudget: 1500,
    })
    expect(readChainLimits({ maxDepth: 99, tokenBudget: -1 })).toEqual({
      maxDepth: MAX_DELEGATION_DEPTH,
      tokenBudget: null,
    })
  })

  it('should compute what is left of a budget', () => {
    expect(tokensLeftOf(null, 100)).toBeNull()
    expect(tokensLeftOf(1000, 400)).toBe(600)
    expect(tokensLeftOf(1000, 4000)).toBe(0)
  })

  it('should find the chat agent that started a mention run', () => {
    expect(mentionRootAgentId(null)).toBeNull()
    expect(mentionRootAgentId({ delegatedBy: { agentId: 'a1' } })).toBeNull()
    expect(
      mentionRootAgentId({ delegatedBy: { agentId: 'a1', via: 'mention' } }),
    ).toBe('a1')
  })

  it('should build the payload of a mention child run', () => {
    const payload = mentionTriggerPayload({
      task: 'Faça X',
      callerAgentId: 'a1',
      callerAgentName: 'Vendas',
      conversationId: 'c1',
      tokenBudget: MENTION_CHAIN_MAX_TOKENS,
      chatMode: 'AGENT',
    })
    expect(readMentionPrincipal(payload)).toEqual({ chatMode: 'AGENT' })
    expect(payload.maxDepth).toBe(MENTION_MAX_DEPTH)
    expect(payload.delegatedBy).toMatchObject({ agentId: 'a1', via: 'mention' })
    expect(readChainLimits(payload)).toEqual({
      maxDepth: MENTION_MAX_DEPTH,
      tokenBudget: MENTION_CHAIN_MAX_TOKENS,
    })
  })

  it('should carry the deadline of a mention chain', () => {
    const payload = mentionTriggerPayload({
      task: 'Faça X',
      callerAgentId: 'a1',
      callerAgentName: 'Vendas',
      conversationId: 'c1',
      tokenBudget: MENTION_CHAIN_MAX_TOKENS,
      chatMode: 'AGENT',
      deadlineAt: 1_700_000_000_000,
    })
    expect(readChainDeadline(payload)).toBe(1_700_000_000_000)
    expect(readChainDeadline({})).toBeNull()
    expect(readChainDeadline(null)).toBeNull()
    expect(readChainDeadline({ deadlineAt: 'x' })).toBeNull()
  })

  it('should say why an agent cannot be mentioned', () => {
    const agent = {
      id: 'a2',
      name: 'Financeiro',
      systemKey: null,
      mode: 'BOTH' as const,
      enabled: true,
      ownerId: 'u1',
      ownerAcceptedAt: new Date(),
    }
    expect(mentionBlockReason(agent, 'a1')).toBeNull()
    expect(
      mentionBlockReason({ ...agent, ownerAcceptedAt: null }, 'a1'),
    ).toContain('não aceitou')
    expect(mentionBlockReason(agent, 'a2')).toContain('si mesmo')
    expect(
      mentionBlockReason({ ...agent, systemKey: 'steel-ai' }, 'a1'),
    ).toContain('Steel AI')
    expect(
      mentionBlockReason({ ...agent, mode: 'AUTONOMOUS' }, 'a1'),
    ).toContain('não aceita conversa')
    expect(mentionBlockReason({ ...agent, enabled: false }, 'a1')).toContain(
      'pausado',
    )
    expect(mentionBlockReason({ ...agent, ownerId: null }, 'a1')).toContain(
      'sem responsável',
    )
  })
})

describe('mention principal (intersection of permissions)', () => {
  it('should read the chat mode the chain carries', () => {
    expect(
      readMentionPrincipal({ principal: { chatMode: 'EXPLORE' } }),
    ).toEqual({ chatMode: 'EXPLORE' })
    expect(readMentionPrincipal({ principal: { chatMode: 'x' } })).toBeNull()
    expect(readMentionPrincipal({})).toBeNull()
    expect(readMentionPrincipal(null)).toBeNull()
  })

  it('should let the agent AUTO stand only in an Autopilot chat', () => {
    expect(mentionForcesApproval('AUTOPILOT')).toBe(false)
    expect(mentionForcesApproval('AGENT')).toBe(true)
    expect(mentionForcesApproval('EXPLORE')).toBe(true)
    expect(mentionForcesApproval('TEST')).toBe(true)
  })
})
