import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/services/ai-skill.service')
vi.mock('@/src/services/steel-agent.service')
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))

import { auditMutation } from '@/lib/axiom/audit'
import { AiSkillService } from '@/src/services/ai-skill.service'
import { SteelAgentService } from '@/src/services/steel-agent.service'
import { STEEL_AI_TOOLS } from '../ai/tools'
import {
  AGENT_CHAT_TOOLS,
  agentSaveSkillTool,
  agentSetRoutineTool,
} from '../ai/tools/agent-self'
import { findTool, validateToolRegistry } from '../ai/tools/registry'

const skills = vi.mocked(AiSkillService)
const agents = vi.mocked(SteelAgentService)
const AGENT_CTX = {
  workspaceId: 'ws1',
  actorId: 'u1',
  source: 'assistant' as const,
  chatAgentId: 'ag1',
  conversationId: 'c1',
}
const PLAIN_CTX = {
  workspaceId: 'ws1',
  actorId: 'u1',
  source: 'assistant' as const,
}

beforeEach(() => vi.clearAllMocks())

describe('agent self-management tools', () => {
  it('are valid write tools kept out of the shared registry', () => {
    expect(validateToolRegistry(AGENT_CHAT_TOOLS)).toEqual([])
    for (const tool of AGENT_CHAT_TOOLS) {
      expect(tool.kind).not.toBe('READ')
      expect(STEEL_AI_TOOLS).not.toContain(tool)
      expect(findTool(tool.name)).toBe(tool)
    }
  })

  it('refuse to run outside the chat of an agent', async () => {
    const args = expectOk(
      agentSaveSkillTool.parse({
        slug: 'resumo',
        name: 'Resumo',
        description: 'Resume o dia',
        instructions: 'Resuma.',
      }),
    )
    expectErr(await agentSaveSkillTool.execute(PLAIN_CTX, args))
    expect(skills.create).not.toHaveBeenCalled()
  })

  it('saves a skill bound to the chat agent, as the chatting user', async () => {
    skills.create.mockResolvedValue(
      ok({ id: 's1', slug: 'resumo', name: 'Resumo' } as never),
    )
    const args = expectOk(
      agentSaveSkillTool.parse({
        slug: 'resumo',
        name: 'Resumo',
        description: 'Resume o dia',
        instructions: 'Resuma.',
      }),
    )
    expectOk(await agentSaveSkillTool.execute(AGENT_CTX, args))
    expect(skills.create).toHaveBeenCalledWith(
      'u1',
      'ws1',
      expect.objectContaining({
        agentId: 'ag1',
        scope: 'PERSONAL',
        slug: 'resumo',
      }),
    )
  })

  it('rejects an invalid cron before proposing anything', () => {
    expectErr(agentSetRoutineTool.parse({ cron: 'todo dia' }))
    expectOk(agentSetRoutineTool.parse({ cron: '0 9 * * 1-5' }))
  })

  it('sets the routine of the chat agent and audits it', async () => {
    agents.update.mockResolvedValue(ok({} as never))
    const args = expectOk(agentSetRoutineTool.parse({ cron: '0 9 * * 1-5' }))
    expectOk(await agentSetRoutineTool.execute(AGENT_CTX, args))
    expect(agents.update).toHaveBeenCalledWith(
      'u1',
      'ws1',
      'ag1',
      expect.objectContaining({
        mode: 'BOTH',
        triggerType: 'SCHEDULE',
        cron: '0 9 * * 1-5',
      }),
    )
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'steel_agent',
        action: 'update',
      }),
    )
  })

  it('previews without writing', async () => {
    const args = expectOk(agentSetRoutineTool.parse({ cron: '0 9 * * 1-5' }))
    const preview = agentSetRoutineTool.preview as NonNullable<
      typeof agentSetRoutineTool.preview
    >
    expectOk(await preview(AGENT_CTX, args))
    expect(agents.update).not.toHaveBeenCalled()
  })

  const skillInput = {
    slug: 'resumo',
    name: 'Resumo',
    description: 'Resume o dia',
    instructions: 'Resuma.',
  }

  it('previews a skill for the workspace and refuses outside an agent chat', async () => {
    const args = expectOk(
      agentSaveSkillTool.parse({ ...skillInput, scope: 'workspace' }),
    )
    const preview = agentSaveSkillTool.preview as NonNullable<
      typeof agentSaveSkillTool.preview
    >
    const shown = expectOk(await preview(AGENT_CTX, args))
    expect(shown.title).toBe('Criar a skill /resumo')
    expect(JSON.stringify(shown.fields)).toContain('Todo o workspace')
    expectErr(await preview(PLAIN_CTX, args))
  })

  it('saves a workspace skill and propagates a service failure', async () => {
    const args = expectOk(
      agentSaveSkillTool.parse({ ...skillInput, scope: 'workspace' }),
    )
    skills.create.mockResolvedValueOnce(err(databaseError('down')))
    expectErr(await agentSaveSkillTool.execute(AGENT_CTX, args))
    expect(skills.create).toHaveBeenCalledWith(
      'u1',
      'ws1',
      expect.objectContaining({ scope: 'WORKSPACE', agentId: 'ag1' }),
    )
  })

  it('rejects a slug the skill schema does not accept', async () => {
    const args = expectOk(
      agentSaveSkillTool.parse({ ...skillInput, slug: 'Com Espaço' }),
    )
    expectErr(await agentSaveSkillTool.execute(AGENT_CTX, args))
    expect(skills.create).not.toHaveBeenCalled()
  })

  it('refuses the routine outside an agent chat, in preview and execute', async () => {
    const args = expectOk(agentSetRoutineTool.parse({ cron: '0 9 * * 1-5' }))
    const preview = agentSetRoutineTool.preview as NonNullable<
      typeof agentSetRoutineTool.preview
    >
    expectErr(await preview(PLAIN_CTX, args))
    expectErr(await agentSetRoutineTool.execute(PLAIN_CTX, args))
    expect(agents.update).not.toHaveBeenCalled()
  })

  it('pauses the routine and propagates a service failure', async () => {
    const args = expectOk(
      agentSetRoutineTool.parse({ cron: '0 9 * * 1-5', enabled: false }),
    )
    agents.update.mockResolvedValueOnce(ok({} as never))
    const paused = expectOk(await agentSetRoutineTool.execute(AGENT_CTX, args))
    expect(paused.summary).toBe('Rotina pausada')
    expect(agents.update).toHaveBeenCalledWith(
      'u1',
      'ws1',
      'ag1',
      expect.objectContaining({ enabled: false }),
    )

    agents.update.mockResolvedValueOnce(err(databaseError('down')))
    expectErr(await agentSetRoutineTool.execute(AGENT_CTX, args))
  })

  it('creates the routine paused unless told otherwise', async () => {
    const args = expectOk(agentSetRoutineTool.parse({ cron: '0 8 * * 1' }))
    expect(args.enabled).toBe(false)
    agents.update.mockResolvedValueOnce(ok({} as never))
    const created = expectOk(await agentSetRoutineTool.execute(AGENT_CTX, args))
    expect(created.summary).toBe('Rotina pausada')
    expect(agents.update).toHaveBeenCalledWith(
      'u1',
      'ws1',
      'ag1',
      expect.objectContaining({ enabled: false, mode: 'BOTH' }),
    )
    const preview = agentSetRoutineTool.preview as NonNullable<
      typeof agentSetRoutineTool.preview
    >
    const shown = expectOk(await preview(AGENT_CTX, args))
    expect(JSON.stringify(shown.fields)).toContain('Pausada')
  })
})
