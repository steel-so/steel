import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeAiConversation,
  createFakeAiMessage,
  createFakeAiPendingAction,
} from '@/src/__tests__/factories/steel-ai.factory'
import { createFakeSteelAgentWithRelations } from '@/src/__tests__/factories/steel-agent.factory'
import { createFakeUser } from '@/src/__tests__/factories/user.factory'
import { createFakeUserPreference } from '@/src/__tests__/factories/user-preference.factory'
import { createFakeWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { crmCampaignProposeLaunchTool } from '@/src/lib/ai/tools/crm/campaign-launch'
import type {
  AiChatRequest,
  AiChatResponse,
  AiProvider,
  AiStreamChunk,
  AiToolCall,
} from '@/src/lib/ai/types'
import { ok } from '@/src/lib/result'
import type { SteelAiStreamEvent } from '@/types/steel-ai'

const tools = vi.hoisted(() => ({ list: [] as unknown[] }))

vi.mock('@/src/services/crm-campaign-launch.service', () => ({
  CAMPAIGN_OPT_IN_NOTICE: 'Orientação, não prova de consentimento.',
  CrmCampaignLaunchService: { plan: vi.fn(), launch: vi.fn() },
}))
vi.mock('@/src/services/crm-campaign.service', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/src/services/crm-campaign.service')
  >()),
  // The launch tool reads the draft's start; these flows use an unscheduled one.
  CrmCampaignService: {
    get: vi.fn(async () => ({ ok: true, value: { scheduledAt: null } })),
  },
}))
vi.mock('@/src/repositories/crm-campaign.repository', () => ({
  CrmCampaignRepository: {
    listByWorkspace: vi.fn(),
    listRecentDrafts: vi.fn(),
    findNewestDraftCreatedSince: vi.fn(),
  },
}))

vi.mock('../steel-agent-chat', () => ({ resolveChatAgent: vi.fn() }))
vi.mock('../steel-agent-system', () => ({ ensureSystemAgent: vi.fn() }))
vi.mock('../steel-ai-mention.service')

vi.mock('@/src/lib/ai/tools/registry', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/src/lib/ai/tools/registry')>()
  type Tools = Parameters<typeof actual.availableTools>[2]
  return {
    ...actual,
    resolveToolAccess: vi.fn(),
    availableTools: vi.fn(
      (
        access: Parameters<typeof actual.availableTools>[0],
        mode: 'EXPLORE' | 'AGENT',
        list?: Tools,
      ) => actual.availableTools(access, mode, list ?? (tools.list as Tools)),
    ),
    toolMeta: vi.fn((name: string) =>
      actual.toolMeta(name, tools.list as Tools),
    ),
  }
})
vi.mock('@/src/repositories/ai-conversation.repository')
vi.mock('@/src/repositories/ai-pending-action.repository')
vi.mock('@/src/repositories/ai-settings.repository')
vi.mock('@/src/repositories/user.repository')
vi.mock('@/src/repositories/user-preference.repository')
vi.mock('@/src/repositories/workspace.repository')
vi.mock('@/src/services/ai-usage.service')
vi.mock('@/src/services/ai-attachment.service')
vi.mock('@/src/repositories/ai-attachment.repository')
vi.mock('@/src/repositories/ai-action-log.repository')
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/src/lib/ai/context/skills', () => ({
  resolveSkillInvocation: vi.fn(async (_ctx: unknown, content: string) => ({
    skill: null,
    content,
  })),
  skillsCatalogForPrompt: vi.fn(async () => ''),
}))
vi.mock('@/src/lib/ai/context/memory', () => ({
  memoryForPrompt: vi.fn(async () => ''),
}))
vi.mock('@/src/services/ai-memory.service')
vi.mock('@/src/services/platform-ai-settings.service', () => ({
  PlatformAiSettingsService: {
    getCostMargin: vi.fn(async () => 2),
    getRoutingDefaults: vi.fn(async () => ({
      taskModels: {
        CLASSIFICATION: null,
        CONVERSATION: null,
        ASSISTANT: null,
        AGENT: null,
      },
      failoverEnabled: true,
    })),
  },
}))
vi.mock('@/src/services/ai-settings.service', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/src/services/ai-settings.service')
  >()),
  // Provider keys are not set in unit tests: usable = enabled.
  isModelUsable: vi.fn((settings: { enabledModels: string[] }, key: string) =>
    settings.enabledModels.includes(key),
  ),
}))

import { resolveToolAccess } from '@/src/lib/ai/tools/registry'
import { AiActionLogRepository } from '@/src/repositories/ai-action-log.repository'
import { AiAttachmentRepository } from '@/src/repositories/ai-attachment.repository'
import {
  AiConversationRepository,
  AiMessageRepository,
} from '@/src/repositories/ai-conversation.repository'
import { AiPendingActionRepository } from '@/src/repositories/ai-pending-action.repository'
import { CrmCampaignRepository } from '@/src/repositories/crm-campaign.repository'
import { UserRepository } from '@/src/repositories/user.repository'
import { UserPreferenceRepository } from '@/src/repositories/user-preference.repository'
import { WorkspaceRepository } from '@/src/repositories/workspace.repository'
import { AiAttachmentService } from '@/src/services/ai-attachment.service'
import {
  AiUsageService,
  type PreparedAiCall,
} from '@/src/services/ai-usage.service'
import { CrmCampaignLaunchService } from '@/src/services/crm-campaign-launch.service'
import { resolveChatAgent } from '../steel-agent-chat'
import { ensureSystemAgent } from '../steel-agent-system'
import { SteelAiChatService } from '../steel-ai-chat.service'

const attachmentService = vi.mocked(AiAttachmentService)
const actionLogs = vi.mocked(AiActionLogRepository)
const attachmentRepo = vi.mocked(AiAttachmentRepository)

const mockedAccess = vi.mocked(resolveToolAccess)
const conversations = vi.mocked(AiConversationRepository)
const messages = vi.mocked(AiMessageRepository)
const pendingRepo = vi.mocked(AiPendingActionRepository)
const users = vi.mocked(UserRepository)
const preferences = vi.mocked(UserPreferenceRepository)
const workspaces = vi.mocked(WorkspaceRepository)
const aiUsage = vi.mocked(AiUsageService)

const ACCESS = {
  modules: ['CRM' as const],
  isPrivileged: true,
  permissions: null,
  agentModeEnabled: true,
  aiEnabled: true,
  agentsEnabled: true,
  autopilotEnabled: false,
}

interface Round {
  deltas?: string[]
  response?: Partial<AiChatResponse>
  throws?: Error
}

function response(overrides: Partial<AiChatResponse> = {}): AiChatResponse {
  const toolCalls = overrides.toolCalls ?? []
  const text = overrides.text ?? ''
  return {
    text,
    toolCalls,
    message: {
      role: 'assistant',
      content: text,
      ...(toolCalls.length > 0 && { toolCalls }),
      raw: { provider: 'openai', content: [] },
    },
    usage: { inputTokens: 10, outputTokens: 5 },
    stopReason: toolCalls.length > 0 ? 'tool_use' : 'end',
    ...overrides,
  }
}

function fakeProvider(rounds: Round[], title: Partial<AiChatResponse> = {}) {
  const requests: AiChatRequest[] = []
  const chatStream = vi.fn((request: AiChatRequest) => {
    requests.push(structuredClone(request))
    const round = rounds.shift() ?? { response: { text: 'fim' } }
    return (async function* (): AsyncGenerator<AiStreamChunk> {
      if (round.throws) throw round.throws
      for (const delta of round.deltas ?? []) yield { type: 'text', delta }
      if (round.response) {
        yield { type: 'done', response: response(round.response) }
      }
    })()
  })
  const chat = vi.fn(async () => response({ text: 'Título', ...title }))
  const provider = { id: 'openai', chat, chatStream } as unknown as AiProvider
  return { provider, chatStream, chat, requests }
}

function prepared(provider: AiProvider): PreparedAiCall {
  return {
    feature: 'STEEL_ASSISTANT',
    provider,
    model: {
      key: 'openai:gpt-4o-mini',
      provider: 'openai',
      model: 'gpt-4o-mini',
      label: 'GPT-4o mini',
    },
    usdPer1kTokens: 4,
  }
}

const SYSTEM_AGENT = createFakeSteelAgentWithRelations({
  id: 'sys1',
  workspaceId: 'ws1',
  systemKey: 'steel-ai',
  mode: 'CHAT',
})

const conversation = createFakeAiConversation({
  id: 'conv1',
  workspaceId: 'ws1',
  userId: 'u1',
  title: null,
})

function setup(
  options: {
    rounds?: Round[]
    title?: Partial<AiChatResponse>
    history?: ReturnType<typeof createFakeAiMessage>[]
    conversationOverrides?: Partial<typeof conversation>
  } = {},
) {
  const fake = fakeProvider(options.rounds ?? [], options.title)
  mockedAccess.mockResolvedValue(ok(ACCESS))
  vi.mocked(ensureSystemAgent).mockResolvedValue(ok(SYSTEM_AGENT))
  vi.mocked(resolveChatAgent).mockResolvedValue(ok(SYSTEM_AGENT))
  conversations.findById.mockResolvedValue(
    ok({ ...conversation, ...options.conversationOverrides }),
  )
  conversations.update.mockImplementation(async (id, data) =>
    ok({ ...conversation, id, ...data } as typeof conversation),
  )
  conversations.setTitleIfEmpty.mockResolvedValue(ok(true))
  aiUsage.prepare.mockResolvedValue(ok(prepared(fake.provider)))
  aiUsage.record.mockResolvedValue(undefined)
  users.findById.mockResolvedValue(ok(createFakeUser({ name: 'Ana' })))
  workspaces.findById.mockResolvedValue(
    ok(createFakeWorkspace({ name: 'Acme' })),
  )
  preferences.findByUserId.mockResolvedValue(
    ok(createFakeUserPreference({ timezone: 'America/Manaus' })),
  )
  messages.listRecent.mockResolvedValue(ok(options.history ?? []))
  messages.createMany.mockImplementation(async (rows) =>
    ok(rows.map((row) => createFakeAiMessage({ ...(row as object) }) as never)),
  )
  messages.createChoiceAnswer.mockImplementation(async (_toolId, row) =>
    ok(createFakeAiMessage({ ...(row as object) }) as never),
  )
  pendingRepo.create.mockImplementation(async (data) =>
    ok(
      createFakeAiPendingAction({
        id: 'act1',
        ...data,
        args: data.args as never,
        preview: data.preview as never,
      }),
    ),
  )
  pendingRepo.complete.mockImplementation(async (id, data) =>
    ok(
      createFakeAiPendingAction({
        id,
        conversationId: 'conv1',
        toolCallId: 'c1',
        status: data.status,
        result: (data.result ?? null) as never,
        error: data.error ?? null,
        autoExecuted: true,
        preview: { title: 'Criar chamado “Impressora”', summary: 'x' },
      }),
    ),
  )
  actionLogs.create.mockResolvedValue(ok({} as never))
  attachmentService.loadForSend.mockResolvedValue(ok([]))
  attachmentService.historyNotes.mockResolvedValue(new Map())
  attachmentRepo.attachToMessage.mockResolvedValue(ok(1))
  return fake
}

async function send(input: {
  content: string
  mode?: 'EXPLORE' | 'AGENT' | 'AUTOPILOT' | 'TEST'
  modelKey?: string
  attachmentIds?: string[]
}) {
  const result = await SteelAiChatService.sendMessage(
    'u1',
    'ws1',
    'conv1',
    input,
  )
  const iterable = expectOk(result)
  const events: SteelAiStreamEvent[] = []
  for await (const event of iterable) events.push(event)
  return events
}

const types = (events: SteelAiStreamEvent[]) => events.map((e) => e.type)
const call = (id: string, name: string, args = {}): AiToolCall => ({
  id,
  name,
  arguments: args,
})


const launchService = vi.mocked(CrmCampaignLaunchService)
const campaignRepo = vi.mocked(CrmCampaignRepository)

const NAME = 'Novidades do Steel AI'

const PLAN = {
  campaignId: 'camp-new',
  name: NAME,
  channels: ['WHATSAPP' as const],
  lists: 1,
  messages: 6,
  reach: { email: null, whatsapp: { reachable: 6, optedOut: 0, missing: 0 } },
  whatsappTemplate: 'boas_vindas',
  emailSubject: null,
  emailFrom: null,
  sendWindowStartHour: 9,
  sendWindowEndHour: 18,
  sendWeekdaysOnly: true,
  sendIntervalSeconds: 30,
  scheduledAt: null,
  planRemaining: 900,
  numberQuality: 'GREEN' as const,
  templateQuality: 'GREEN' as const,
  emailLegalBasis: null,
  whatsappLegalBasis: 'LEGITIMATE_INTEREST' as const,
}

const CHAT_START = new Date('2026-12-22T15:00:00.000Z')
const OVERRIDES = { mode: 'AGENT' as const, title: 'x' }

/** A draft made by the card in this chat, and two older ones of the user. */
const made = {
  id: 'camp-new',
  name: NAME,
  status: 'DRAFT',
  createdById: 'u1',
  firstChannel: 'WHATSAPP',
  whatsappEnabled: true,
  emailEnabled: false,
  audience: { mailingListIds: ['ml1'] },
  createdAt: new Date('2026-12-22T15:05:00.000Z'),
  updatedAt: new Date('2026-12-22T15:06:00.000Z'),
}
const older = (id: string, name: string) => ({
  ...made,
  id,
  name,
  createdAt: new Date('2026-12-21T09:00:00.000Z'),
  updatedAt: new Date('2026-12-22T14:00:00.000Z'),
})

beforeEach(() => {
  vi.clearAllMocks()
  // This chat opened the campaign card at CHAT_START (read from its own history).
  messages.firstToolCallAt.mockResolvedValue(ok(CHAT_START))
  tools.list = [crmCampaignProposeLaunchTool]
  campaignRepo.listByWorkspace.mockResolvedValue(
    ok([made, older('old-1', 'Teste A'), older('old-2', 'Teste B')] as never),
  )
  campaignRepo.listRecentDrafts.mockResolvedValue(
    ok([made, older('old-1', 'Teste A')] as never),
  )
  campaignRepo.findNewestDraftCreatedSince.mockResolvedValue(ok(made as never))
  launchService.plan.mockResolvedValue(ok(PLAN))
})

const pendingPreview = () =>
  pendingRepo.create.mock.calls.map((c) => c[0].preview as { title: string })

describe('launch guided by the campaign the chat just created (fake model)', () => {
  it('names the new draft in the prompt even with several recent drafts', async () => {
    const fake = setup({
      rounds: [{ response: { text: 'ok' } }],
      conversationOverrides: { ...OVERRIDES },
    })

    await send({ content: 'quero enviar a campanha Novidades do Steel AI' })

    const system = fake.requests[0]?.system ?? ''
    expect(system).toContain('campaignId camp-new')
    expect(system).toContain(`nome "${NAME}"`)
    expect(campaignRepo.findNewestDraftCreatedSince).toHaveBeenCalledWith(
      'ws1',
      'u1',
      CHAT_START,
    )
  })

  it('shows the launch card with 6 recipients, no search and no canned error', async () => {
    const fake = setup({
      rounds: [
        {
          response: {
            toolCalls: [
              call('c1', 'crm_campaign_propose_launch', {
                campaignId: 'camp-new',
              }),
            ],
          },
        },
        { response: { text: 'Confirme na tela.' } },
      ],
      conversationOverrides: { ...OVERRIDES },
    })

    const events = await send({
      content: 'quero enviar a campanha Novidades do Steel AI',
    })

    expect(types(events)).toContain('action.pending')
    expect(pendingPreview()[0].title).toContain('6 destinatário(s)')
    expect(launchService.plan).toHaveBeenCalledWith('u1', 'ws1', 'camp-new')
    expect(launchService.launch).not.toHaveBeenCalled()
    expect(JSON.stringify(events)).not.toContain('Não consegui aplicar')
    const offered = (fake.requests[0]?.tools ?? []).map((t) => t.name)
    expect(offered).toContain('crm_campaign_propose_launch')
    expect(offered).not.toContain('ws_search')
  })

  it('finds the chat draft when the model sends no id and no name', async () => {
    setup({
      rounds: [
        {
          response: {
            toolCalls: [call('c1', 'crm_campaign_propose_launch', {})],
          },
        },
        { response: { text: 'Confirme na tela.' } },
      ],
      conversationOverrides: { ...OVERRIDES },
    })

    const events = await send({ content: 'pode ir' })

    expect(types(events)).toContain('action.pending')
    expect(launchService.plan).toHaveBeenCalledWith('u1', 'ws1', 'camp-new')
    expect(launchService.launch).not.toHaveBeenCalled()
  })

  it('keeps the campaign in focus after a long chat (40 exchanges)', async () => {
    const talk = Array.from({ length: 80 }, (_, i) =>
      createFakeAiMessage({
        role: i % 2 === 0 ? 'USER' : 'ASSISTANT',
        content: `troca ${i}`,
        createdAt: new Date(CHAT_START.getTime() + (i + 1) * 60_000),
      }),
    )
    const fake = setup({
      rounds: [{ response: { text: 'ok' } }],
      history: talk,
      conversationOverrides: { ...OVERRIDES },
    })

    await send({ content: 'pode ir' })

    expect(fake.requests[0]?.system ?? '').toContain('campaignId camp-new')
    expect(campaignRepo.findNewestDraftCreatedSince).toHaveBeenCalledWith(
      'ws1',
      'u1',
      CHAT_START,
    )
  })

  it('names no campaign when this chat never opened the card', async () => {
    messages.firstToolCallAt.mockResolvedValue(ok(null))
    const fake = setup({
      rounds: [{ response: { text: 'ok' } }],
      conversationOverrides: { ...OVERRIDES },
    })

    await send({ content: 'quero enviar a campanha Novidades do Steel AI' })

    expect(fake.requests[0]?.system ?? '').not.toContain('campaignId camp-new')
    expect(campaignRepo.findNewestDraftCreatedSince).not.toHaveBeenCalled()
  })
})
