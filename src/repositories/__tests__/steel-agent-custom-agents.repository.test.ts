import { describe, expect, it } from 'vitest'
import {
  seedAiMemory,
  seedAiSkill,
} from '@/src/__tests__/factories/ai-skill-memory.factory'
import { seedSteelAgent } from '@/src/__tests__/factories/steel-agent.factory'
import { seedAiConversation } from '@/src/__tests__/factories/steel-ai.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { AiConversationRepository } from '../ai-conversation.repository'
import { SteelAgentRepository } from '../steel-agent.repository'

describe('custom agents schema (migration 20261229110000)', () => {
  it('defaults existing-style agents to AUTONOMOUS with null visual and model', async () => {
    const workspace = await seedWorkspace()
    const agent = await seedSteelAgent({ workspaceId: workspace.id })

    expect(agent.mode).toBe('AUTONOMOUS')
    expect(agent.avatarConfig).toBeNull()
    expect(agent.modelKey).toBeNull()
  })

  it('stores avatarConfig, modelKey and a CHAT mode', async () => {
    const workspace = await seedWorkspace()
    const agent = await seedSteelAgent({
      workspaceId: workspace.id,
      mode: 'CHAT',
      modelKey: 'openai:gpt-test',
      avatarConfig: { shape: 'robot', color: '#112233' },
    })

    expect(agent.mode).toBe('CHAT')
    expect(agent.modelKey).toBe('openai:gpt-test')
    expect(agent.avatarConfig).toEqual({ shape: 'robot', color: '#112233' })
  })

  it('keeps agentId null on conversations, memories and skills by default', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const [conversation, memory, skill] = await Promise.all([
      seedAiConversation(workspace.id, user.id),
      seedAiMemory(workspace.id),
      seedAiSkill(workspace.id),
    ])

    expect(conversation.agentId).toBeNull()
    expect(memory.agentId).toBeNull()
    expect(skill.agentId).toBeNull()
  })

  it('deleting an agent keeps the conversation and soft-deletes its memories and skills', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const agent = await seedSteelAgent({ workspaceId: workspace.id })
    const [conversation, memory, skill] = await Promise.all([
      seedAiConversation(workspace.id, user.id, { agentId: agent.id }),
      seedAiMemory(workspace.id, { agentId: agent.id }),
      seedAiSkill(workspace.id, { agentId: agent.id }),
    ])

    expectOk(await SteelAgentRepository.delete(agent.id))

    const kept = await prisma.aiConversation.findUnique({
      where: { id: conversation.id },
    })
    expect(kept?.agentId).toBeNull()
    // Its chats stay as read-only history.
    expect(kept?.archivedAt).not.toBeNull()
    const keptMemory = await prisma.aiMemory.findUnique({
      where: { id: memory.id },
    })
    expect(keptMemory?.deletedAt).not.toBeNull()
    expect(keptMemory?.agentId).toBeNull()
    const keptSkill = await prisma.aiSkill.findUnique({
      where: { id: skill.id },
    })
    expect(keptSkill?.deletedAt).not.toBeNull()
    expect(keptSkill?.agentId).toBeNull()
  })

  it('lists the default Steel IA history apart from each agent history', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const agent = await seedSteelAgent({
      workspaceId: workspace.id,
      mode: 'CHAT',
    })
    const [plain, withAgent] = await Promise.all([
      seedAiConversation(workspace.id, user.id),
      seedAiConversation(workspace.id, user.id, { agentId: agent.id }),
    ])

    const defaults = expectOk(
      await AiConversationRepository.listByUser(workspace.id, user.id),
    )
    const forAgent = expectOk(
      await AiConversationRepository.listByUser(
        workspace.id,
        user.id,
        undefined,
        agent.id,
      ),
    )

    expect(defaults.map((c) => c.id)).toEqual([plain.id])
    expect(forAgent.map((c) => c.id)).toEqual([withAgent.id])
  })
})
