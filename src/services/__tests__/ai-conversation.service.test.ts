import { describe, expect, it, vi } from 'vitest'
import { createFakeWorkspaceAiSettings } from '@/src/__tests__/factories/ai-settings.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { createFakeProfile } from '@/src/__tests__/factories/profile.factory'
import { createFakeSteelAgentWithRelations } from '@/src/__tests__/factories/steel-agent.factory'
import {
  createFakeAiActionLog,
  createFakeAiAttachment,
  createFakeAiConversation,
  createFakeAiMessage,
  createFakeAiPendingAction,
} from '@/src/__tests__/factories/steel-ai.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import {
  aiConversationNotFound,
  steelAgentsPaused,
} from '@/src/errors/app-error'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/ai-conversation.repository')
vi.mock('@/src/repositories/ai-pending-action.repository')
vi.mock('@/src/repositories/ai-action-log.repository')
vi.mock('@/src/repositories/ai-settings.repository')
vi.mock('@/src/repositories/ai-attachment.repository')
vi.mock('@/src/services/ai-settings.service', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/src/services/ai-settings.service')
  >()),
  // Provider keys are not set in unit tests: usable = enabled.
  isModelUsable: vi.fn((settings: { enabledModels: string[] }, key: string) =>
    settings.enabledModels.includes(key),
  ),
}))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('../steel-agent-chat', () => ({ resolveChatAgent: vi.fn() }))
vi.mock('../steel-agent-system', () => ({ ensureSystemAgent: vi.fn() }))

import { auditMutation } from '@/lib/axiom/audit'
import { AiActionLogRepository } from '@/src/repositories/ai-action-log.repository'
import { AiAttachmentRepository } from '@/src/repositories/ai-attachment.repository'
import {
  AiConversationRepository,
  AiMessageRepository,
} from '@/src/repositories/ai-conversation.repository'
import { AiPendingActionRepository } from '@/src/repositories/ai-pending-action.repository'
import { WorkspaceAiSettingsRepository } from '@/src/repositories/ai-settings.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { AiActionLogService } from '../ai-action-log.service'
import {
  AiConversationService,
  checkSteelAiMode,
} from '../ai-conversation.service'
import { resolveChatAgent } from '../steel-agent-chat'
import { ensureSystemAgent } from '../steel-agent-system'

const attachments = vi.mocked(AiAttachmentRepository)

const memberships = vi.mocked(MembershipRepository)
const conversations = vi.mocked(AiConversationRepository)
const messages = vi.mocked(AiMessageRepository)
const actions = vi.mocked(AiPendingActionRepository)
const logs = vi.mocked(AiActionLogRepository)
const settings = vi.mocked(WorkspaceAiSettingsRepository)
const audit = vi.mocked(auditMutation)

const conversation = createFakeAiConversation({
  id: 'conv1',
  workspaceId: 'ws1',
  userId: 'u1',
})

const SYSTEM_AGENT = createFakeSteelAgentWithRelations({
  id: 'sys1',
  workspaceId: 'ws1',
  systemKey: 'steel-ai',
  mode: 'CHAT',
})

function asMember(role: 'OWNER' | 'MEMBER' | null = 'MEMBER') {
  memberships.findByUserAndWorkspace.mockResolvedValue(
    ok(role ? createFakeMembership({ role }) : null),
  )
  conversations.findById.mockResolvedValue(ok(conversation))
  settings.findByWorkspace.mockResolvedValue(ok(null))
  attachments.listSentByConversation.mockResolvedValue(ok([]))
  vi.mocked(ensureSystemAgent).mockResolvedValue(ok(SYSTEM_AGENT))
  vi.mocked(resolveChatAgent).mockResolvedValue(ok(SYSTEM_AGENT))
  conversations.findActive.mockResolvedValue(ok(null))
}

describe('AiConversationService', () => {
  it('list() should return the caller conversations', async () => {
    asMember()
    conversations.listByUser.mockResolvedValue(ok([conversation]))
    const list = expectOk(await AiConversationService.list('u1', 'ws1', 'cha'))
    expect(list.map((c) => c.id)).toEqual(['conv1'])
    expect(conversations.listByUser).toHaveBeenCalledWith(
      'ws1',
      'u1',
      'cha',
      'sys1',
      false,
    )
  })

  it('list() should list the archived history of an agent on request', async () => {
    asMember()
    conversations.listByUser.mockResolvedValue(ok([conversation]))
    expectOk(
      await AiConversationService.list('u1', 'ws1', undefined, 'a1', true),
    )
    expect(conversations.listByUser).toHaveBeenCalledWith(
      'ws1',
      'u1',
      undefined,
      'a1',
      true,
    )
    expect(ensureSystemAgent).not.toHaveBeenCalled()
  })

  it('create() should return the existing active conversation (idempotent)', async () => {
    asMember()
    conversations.findActive.mockResolvedValue(ok(conversation))
    const dto = expectOk(
      await AiConversationService.create('u1', 'ws1', { mode: 'EXPLORE' }),
    )
    expect(dto.id).toBe('conv1')
    expect(conversations.findActive).toHaveBeenCalledWith('ws1', 'u1', 'sys1')
    expect(conversations.createActive).not.toHaveBeenCalled()
    expect(audit).not.toHaveBeenCalled()
  })

  it('create() with startNew should archive the active conversation and open a new one', async () => {
    asMember()
    conversations.findActive.mockResolvedValue(ok(conversation))
    messages.countByRole.mockResolvedValue(ok(2))
    conversations.update.mockResolvedValue(ok(conversation))
    conversations.createActive.mockResolvedValue(
      ok({ conversation: { ...conversation, id: 'conv2' }, created: true }),
    )
    const dto = expectOk(
      await AiConversationService.create('u1', 'ws1', { startNew: true }),
    )
    expect(dto.id).toBe('conv2')
    expect(conversations.update).toHaveBeenCalledWith('conv1', {
      archivedAt: expect.any(Date),
    })
    expect(conversations.createActive).toHaveBeenCalledTimes(1)
  })

  it('create() with startNew should reuse the active conversation when it has no messages', async () => {
    asMember()
    conversations.findActive.mockResolvedValue(ok(conversation))
    messages.countByRole.mockResolvedValue(ok(0))
    const dto = expectOk(
      await AiConversationService.create('u1', 'ws1', { startNew: true }),
    )
    expect(dto.id).toBe('conv1')
    expect(conversations.update).not.toHaveBeenCalled()
    expect(conversations.createActive).not.toHaveBeenCalled()
  })

  it('create() with startNew and no active conversation should just create one', async () => {
    asMember()
    conversations.createActive.mockResolvedValue(
      ok({ conversation, created: true }),
    )
    expectOk(
      await AiConversationService.create('u1', 'ws1', { startNew: true }),
    )
    expect(conversations.update).not.toHaveBeenCalled()
  })

  it('create() should open the conversation of the requested agent', async () => {
    asMember()
    conversations.createActive.mockResolvedValue(
      ok({ conversation: { ...conversation, agentId: 'a1' }, created: true }),
    )
    const dto = expectOk(
      await AiConversationService.create('u1', 'ws1', {
        mode: 'EXPLORE',
        agentId: 'a1',
      }),
    )
    expect(dto.agentId).toBe('a1')
    expect(ensureSystemAgent).not.toHaveBeenCalled()
    expect(resolveChatAgent).toHaveBeenCalledWith('ws1', 'a1')
    expect(conversations.findActive).toHaveBeenCalledWith('ws1', 'u1', 'a1')
  })

  it('create() should return the winner of a race without auditing twice', async () => {
    asMember()
    conversations.createActive.mockResolvedValue(
      ok({ conversation, created: false }),
    )
    expect(
      expectOk(
        await AiConversationService.create('u1', 'ws1', { mode: 'EXPLORE' }),
      ).id,
    ).toBe('conv1')
    expect(audit).not.toHaveBeenCalled()
  })

  it('create() should respect the workspace kill switch, also for the system agent', async () => {
    asMember()
    vi.mocked(resolveChatAgent).mockResolvedValue(err(steelAgentsPaused()))
    expectErr(
      await AiConversationService.create('u1', 'ws1', { mode: 'EXPLORE' }),
      'STEEL_AGENTS_PAUSED',
    )
    expect(conversations.createActive).not.toHaveBeenCalled()
  })

  it('create() should scope the conversation to the caller workspace', async () => {
    asMember()
    conversations.createActive.mockResolvedValue(
      ok({ conversation, created: true }),
    )
    expectOk(
      await AiConversationService.create('u1', 'ws2', { mode: 'EXPLORE' }),
    )
    expect(ensureSystemAgent).toHaveBeenCalledWith('ws2')
    expect(conversations.findActive).toHaveBeenCalledWith('ws2', 'u1', 'sys1')
  })

  it('update() should refuse to change an archived conversation', async () => {
    asMember()
    conversations.findById.mockResolvedValue(
      ok({ ...conversation, archivedAt: new Date() }),
    )
    expectErr(
      await AiConversationService.update('u1', 'ws1', 'conv1', {
        title: 'x',
      }),
      'CONFLICT',
    )
    expect(conversations.update).not.toHaveBeenCalled()
  })

  it('list() should reject non-members and propagate failures', async () => {
    asMember(null)
    expectErr(await AiConversationService.list('u1', 'ws1'), 'FORBIDDEN')

    asMember()
    conversations.listByUser.mockResolvedValue(err(databaseError()))
    expectErr(await AiConversationService.list('u1', 'ws1'), 'DATABASE_ERROR')
  })

  it('create() should create an explore conversation and audit it', async () => {
    asMember()
    conversations.createActive.mockResolvedValue(
      ok({ conversation: conversation, created: true }),
    )
    const dto = expectOk(
      await AiConversationService.create('u1', 'ws1', {
        title: '',
        mode: 'EXPLORE',
      }),
    )
    expect(dto.id).toBe('conv1')
    expect(conversations.createActive).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      userId: 'u1',
      agentId: 'sys1',
      title: null,
      mode: 'EXPLORE',
      modelKey: null,
    })
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'ai_conversation', action: 'create' }),
    )
  })

  it('create() should allow AGENT only while the workspace switch is on', async () => {
    asMember()
    conversations.createActive.mockResolvedValue(
      ok({ conversation: conversation, created: true }),
    )
    settings.findByWorkspace.mockResolvedValue(
      ok(createFakeWorkspaceAiSettings({ agentModeEnabled: true })),
    )
    expectOk(await AiConversationService.create('u1', 'ws1', { mode: 'AGENT' }))

    settings.findByWorkspace.mockResolvedValue(
      ok(createFakeWorkspaceAiSettings({ agentModeEnabled: false })),
    )
    expectErr(
      await AiConversationService.create('u1', 'ws1', { mode: 'AGENT' }),
      'AI_AGENT_MODE_DISABLED',
    )

    settings.findByWorkspace.mockResolvedValue(err(databaseError()))
    expectErr(
      await AiConversationService.create('u1', 'ws1', { mode: 'AGENT' }),
      'DATABASE_ERROR',
    )
  })

  it('create() should reject non-members and propagate failures', async () => {
    asMember(null)
    expectErr(
      await AiConversationService.create('u1', 'ws1', { mode: 'EXPLORE' }),
      'FORBIDDEN',
    )
    asMember()
    conversations.createActive.mockResolvedValue(err(databaseError()))
    expectErr(
      await AiConversationService.create('u1', 'ws1', { mode: 'EXPLORE' }),
      'DATABASE_ERROR',
    )
  })

  it('get() should return the own conversation or 404', async () => {
    asMember()
    expect(
      expectOk(await AiConversationService.get('u1', 'ws1', 'conv1')).id,
    ).toBe('conv1')
    conversations.findById.mockResolvedValue(err(aiConversationNotFound()))
    expectErr(
      await AiConversationService.get('u1', 'ws1', 'conv1'),
      'AI_CONVERSATION_NOT_FOUND',
    )
    asMember(null)
    expectErr(
      await AiConversationService.get('u1', 'ws1', 'conv1'),
      'FORBIDDEN',
    )
  })

  it('update() should rename, switch mode and pin', async () => {
    asMember()
    conversations.update.mockImplementation(async (id, data) =>
      ok({ ...conversation, id, ...data } as typeof conversation),
    )
    const dto = expectOk(
      await AiConversationService.update('u1', 'ws1', 'conv1', {
        title: 'Novo',
        mode: 'AGENT',
        pinned: true,
      }),
    )
    expect(dto.title).toBe('Novo')
    expect(dto.mode).toBe('AGENT')
    expect(dto.pinnedAt).not.toBeNull()
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'update',
        meta: { workspaceId: 'ws1', fields: ['title', 'mode', 'pinned'] },
      }),
    )
  })

  it('update() should keep an existing pin date and unpin', async () => {
    const pinnedAt = new Date('2026-10-01T00:00:00.000Z')
    asMember()
    conversations.findById.mockResolvedValue(ok({ ...conversation, pinnedAt }))
    conversations.update.mockImplementation(async (id, data) =>
      ok({ ...conversation, id, ...data } as typeof conversation),
    )
    await AiConversationService.update('u1', 'ws1', 'conv1', { pinned: true })
    expect(conversations.update).toHaveBeenLastCalledWith('conv1', { pinnedAt })
    await AiConversationService.update('u1', 'ws1', 'conv1', { pinned: false })
    expect(conversations.update).toHaveBeenLastCalledWith('conv1', {
      pinnedAt: null,
    })
  })

  it('update() should refuse AGENT when off and propagate failures', async () => {
    asMember()
    settings.findByWorkspace.mockResolvedValue(
      ok(createFakeWorkspaceAiSettings({ agentModeEnabled: false })),
    )
    expectErr(
      await AiConversationService.update('u1', 'ws1', 'conv1', {
        mode: 'AGENT',
      }),
      'AI_AGENT_MODE_DISABLED',
    )

    asMember()
    conversations.update.mockResolvedValue(err(databaseError()))
    expectErr(
      await AiConversationService.update('u1', 'ws1', 'conv1', { title: 'x' }),
      'DATABASE_ERROR',
    )

    asMember()
    conversations.findById.mockResolvedValue(err(aiConversationNotFound()))
    expectErr(
      await AiConversationService.update('u1', 'ws1', 'conv1', { title: 'x' }),
      'AI_CONVERSATION_NOT_FOUND',
    )

    asMember(null)
    expectErr(
      await AiConversationService.update('u1', 'ws1', 'conv1', { title: 'x' }),
      'FORBIDDEN',
    )
  })

  it('remove() should soft delete and audit', async () => {
    asMember()
    conversations.softDelete.mockResolvedValue(ok(undefined))
    expect(
      expectOk(await AiConversationService.remove('u1', 'ws1', 'conv1')).id,
    ).toBe('conv1')
    expect(conversations.softDelete).toHaveBeenCalledWith('conv1')
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'delete', targetId: 'conv1' }),
    )
  })

  it('remove() should propagate failures', async () => {
    asMember(null)
    expectErr(await AiConversationService.remove('u1', 'ws1', 'c'), 'FORBIDDEN')
    asMember()
    conversations.findById.mockResolvedValue(err(aiConversationNotFound()))
    expectErr(
      await AiConversationService.remove('u1', 'ws1', 'c'),
      'AI_CONVERSATION_NOT_FOUND',
    )
    asMember()
    conversations.softDelete.mockResolvedValue(err(databaseError()))
    expectErr(
      await AiConversationService.remove('u1', 'ws1', 'c'),
      'DATABASE_ERROR',
    )
  })

  it('listMessages() should fold the transcript', async () => {
    asMember()
    actions.expireOverdue.mockResolvedValue(ok(0))
    messages.listByConversation.mockResolvedValue(
      ok([
        createFakeAiMessage({ id: 'm1', role: 'USER', content: 'Oi' }),
        createFakeAiMessage({
          id: 'm2',
          role: 'ASSISTANT',
          content: 'Olá',
          toolCalls: [{ id: 'c1', name: 'ws_overview', arguments: {} }],
        }),
      ]),
    )
    actions.listByConversation.mockResolvedValue(
      ok([createFakeAiPendingAction({ toolCallId: 'none' })]),
    )
    const list = expectOk(
      await AiConversationService.listMessages('u1', 'ws1', 'conv1'),
    )
    expect(list.map((m) => [m.id, m.role])).toEqual([
      ['m1', 'USER'],
      ['m2', 'ASSISTANT'],
    ])
    expect(actions.expireOverdue).toHaveBeenCalledWith('ws1')
    expect(list[1].toolCalls[0].label).toBe('Consultando o workspace')
  })

  it('listMessages() should propagate failures', async () => {
    asMember(null)
    expectErr(
      await AiConversationService.listMessages('u1', 'ws1', 'c'),
      'FORBIDDEN',
    )

    asMember()
    conversations.findById.mockResolvedValue(err(aiConversationNotFound()))
    expectErr(
      await AiConversationService.listMessages('u1', 'ws1', 'c'),
      'AI_CONVERSATION_NOT_FOUND',
    )

    asMember()
    actions.expireOverdue.mockResolvedValue(err(databaseError()))
    expectErr(
      await AiConversationService.listMessages('u1', 'ws1', 'c'),
      'DATABASE_ERROR',
    )

    asMember()
    actions.expireOverdue.mockResolvedValue(ok(0))
    messages.listByConversation.mockResolvedValue(err(databaseError()))
    actions.listByConversation.mockResolvedValue(ok([]))
    expectErr(
      await AiConversationService.listMessages('u1', 'ws1', 'c'),
      'DATABASE_ERROR',
    )

    messages.listByConversation.mockResolvedValue(ok([]))
    actions.listByConversation.mockResolvedValue(err(databaseError()))
    expectErr(
      await AiConversationService.listMessages('u1', 'ws1', 'c'),
      'DATABASE_ERROR',
    )
  })
})

describe('AiActionLogService.list()', () => {
  it('should let admins read the AI write trail with a clamped limit', async () => {
    memberships.findByUserAndWorkspace.mockResolvedValue(
      ok(createFakeMembership({ role: 'OWNER' })),
    )
    logs.listByWorkspace.mockResolvedValue(ok([createFakeAiActionLog()]))

    const list = expectOk(
      await AiActionLogService.list('u1', 'ws1', {
        targetType: 'crm_task',
        targetId: 't1',
        limit: 999,
      }),
    )
    expect(list).toHaveLength(1)
    expect(logs.listByWorkspace).toHaveBeenCalledWith('ws1', {
      targetType: 'crm_task',
      targetId: 't1',
      limit: 200,
    })

    await AiActionLogService.list('u1', 'ws1')
    expect(logs.listByWorkspace).toHaveBeenLastCalledWith('ws1', {
      targetType: undefined,
      targetId: undefined,
      limit: 50,
    })
  })

  it('should refuse members without audit-log access and propagate failures', async () => {
    memberships.findByUserAndWorkspace.mockResolvedValue(
      ok(
        createFakeMembership({
          role: 'MEMBER',
          profile: createFakeProfile({
            isSystem: false,
            systemKey: null,
            permissions: { tasks: ['VIEW'] },
          }),
        }),
      ),
    )
    expectErr(await AiActionLogService.list('u1', 'ws1'), 'FORBIDDEN')

    memberships.findByUserAndWorkspace.mockResolvedValue(
      ok(createFakeMembership({ role: 'ADMIN' })),
    )
    logs.listByWorkspace.mockResolvedValue(err(databaseError()))
    expectErr(await AiActionLogService.list('u1', 'ws1'), 'DATABASE_ERROR')
  })
})

describe('AiConversationService — Steel AI 2 switches and model', () => {
  it('checkSteelAiMode() should gate AGENT and AUTOPILOT', () => {
    expectOk(checkSteelAiMode(null, 'EXPLORE'))
    expectOk(checkSteelAiMode(null, 'AGENT'))
    expectErr(checkSteelAiMode(null, 'AUTOPILOT'), 'AI_AUTOPILOT_DISABLED')
    const off = createFakeWorkspaceAiSettings({
      agentModeEnabled: false,
      autopilotEnabled: true,
    })
    expectErr(checkSteelAiMode(off, 'AGENT'), 'AI_AGENT_MODE_DISABLED')
    expectErr(checkSteelAiMode(off, 'AUTOPILOT'), 'AI_AGENT_MODE_DISABLED')
    // Teste never writes: allowed with the agent mode off.
    expectOk(checkSteelAiMode(off, 'TEST'))
    expectOk(checkSteelAiMode(null, 'TEST'))
    expectOk(
      checkSteelAiMode(
        createFakeWorkspaceAiSettings({ autopilotEnabled: true }),
        'AUTOPILOT',
      ),
    )
  })

  it('should answer AI_DISABLED on every call when the master switch is off', async () => {
    asMember()
    settings.findByWorkspace.mockResolvedValue(
      ok(createFakeWorkspaceAiSettings({ aiEnabled: false })),
    )
    expectErr(await AiConversationService.list('u1', 'ws1'), 'AI_DISABLED')
    expectErr(
      await AiConversationService.create('u1', 'ws1', { mode: 'EXPLORE' }),
      'AI_DISABLED',
    )
    expectErr(await AiConversationService.get('u1', 'ws1', 'c'), 'AI_DISABLED')
    expectErr(
      await AiConversationService.update('u1', 'ws1', 'c', { pinned: true }),
      'AI_DISABLED',
    )
    expectErr(
      await AiConversationService.remove('u1', 'ws1', 'c'),
      'AI_DISABLED',
    )
    expectErr(
      await AiConversationService.listMessages('u1', 'ws1', 'c'),
      'AI_DISABLED',
    )
    expect(conversations.findById).not.toHaveBeenCalled()
  })

  it('create() should refuse AUTOPILOT on the existing conversation until enabled, then apply it', async () => {
    asMember()
    conversations.findActive.mockResolvedValue(ok(conversation))
    expectErr(
      await AiConversationService.create('u1', 'ws1', { mode: 'AUTOPILOT' }),
      'AI_AUTOPILOT_DISABLED',
    )
    expect(conversations.update).not.toHaveBeenCalled()

    settings.findByWorkspace.mockResolvedValue(
      ok(createFakeWorkspaceAiSettings({ autopilotEnabled: true })),
    )
    conversations.update.mockResolvedValue(
      ok({ ...conversation, mode: 'AUTOPILOT' }),
    )
    const dto = expectOk(
      await AiConversationService.create('u1', 'ws1', { mode: 'AUTOPILOT' }),
    )
    expect(conversations.update).toHaveBeenCalledWith('conv1', {
      mode: 'AUTOPILOT',
    })
    expect(dto.mode).toBe('AUTOPILOT')
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'update',
        targetId: conversation.id,
        meta: { workspaceId: 'ws1', fields: ['mode'] },
      }),
    )
    expect(conversations.createActive).not.toHaveBeenCalled()
  })

  it('create() should allow AUTOPILOT only when the workspace enabled it', async () => {
    asMember()
    expectErr(
      await AiConversationService.create('u1', 'ws1', { mode: 'AUTOPILOT' }),
      'AI_AUTOPILOT_DISABLED',
    )
    settings.findByWorkspace.mockResolvedValue(
      ok(createFakeWorkspaceAiSettings({ autopilotEnabled: true })),
    )
    conversations.createActive.mockResolvedValue(
      ok({
        conversation: { ...conversation, mode: 'AUTOPILOT' },
        created: true,
      }),
    )
    expect(
      expectOk(
        await AiConversationService.create('u1', 'ws1', { mode: 'AUTOPILOT' }),
      ).mode,
    ).toBe('AUTOPILOT')
  })

  it('create() should keep a usable model pick and refuse others', async () => {
    asMember()
    conversations.createActive.mockResolvedValue(
      ok({
        conversation: { ...conversation, modelKey: 'openai:gpt-6.2-sol' },
        created: true,
      }),
    )
    expectOk(
      await AiConversationService.create('u1', 'ws1', {
        mode: 'EXPLORE',
        modelKey: 'openai:gpt-6.2-sol',
      }),
    )
    expect(conversations.createActive).toHaveBeenCalledWith(
      expect.objectContaining({ modelKey: 'openai:gpt-6.2-sol' }),
    )

    settings.findByWorkspace.mockResolvedValue(
      ok(
        createFakeWorkspaceAiSettings({
          enabledModels: ['openai:gpt-6-luna'],
        }),
      ),
    )
    expectErr(
      await AiConversationService.create('u1', 'ws1', {
        mode: 'EXPLORE',
        modelKey: 'openai:gpt-6.2-sol',
      }),
      'AI_MODEL_NOT_ENABLED',
    )
  })

  it('update() should switch or reset the model', async () => {
    asMember()
    conversations.update.mockResolvedValue(ok(conversation))
    expectOk(
      await AiConversationService.update('u1', 'ws1', 'conv1', {
        modelKey: 'anthropic:claude-opus-5',
      }),
    )
    expect(conversations.update).toHaveBeenCalledWith('conv1', {
      modelKey: 'anthropic:claude-opus-5',
    })
    expectOk(
      await AiConversationService.update('u1', 'ws1', 'conv1', {
        modelKey: null,
      }),
    )
    expect(conversations.update).toHaveBeenLastCalledWith('conv1', {
      modelKey: null,
    })
    expectErr(
      await AiConversationService.update('u1', 'ws1', 'conv1', {
        modelKey: 'acme:nope',
      }),
      'AI_MODEL_NOT_ENABLED',
    )
  })

  it('listMessages() should attach the sent files to their user message', async () => {
    asMember()
    actions.expireOverdue.mockResolvedValue(ok(0))
    messages.listByConversation.mockResolvedValue(
      ok([createFakeAiMessage({ id: 'm1', role: 'USER', content: '' })]),
    )
    actions.listByConversation.mockResolvedValue(ok([]))
    attachments.listSentByConversation.mockResolvedValue(
      ok([createFakeAiAttachment({ id: 'a1', messageId: 'm1' })]),
    )
    const [message] = expectOk(
      await AiConversationService.listMessages('u1', 'ws1', 'conv1'),
    )
    expect(message.attachments).toEqual([
      expect.objectContaining({
        id: 'a1',
        url: '/api/workspaces/ws1/ai/conversations/conv1/attachments/a1',
      }),
    ])

    attachments.listSentByConversation.mockResolvedValue(err(databaseError()))
    expectErr(
      await AiConversationService.listMessages('u1', 'ws1', 'conv1'),
      'DATABASE_ERROR',
    )
  })

  it('should propagate a settings lookup failure', async () => {
    asMember()
    settings.findByWorkspace.mockResolvedValue(err(databaseError()))
    expectErr(await AiConversationService.list('u1', 'ws1'), 'DATABASE_ERROR')
  })
})
