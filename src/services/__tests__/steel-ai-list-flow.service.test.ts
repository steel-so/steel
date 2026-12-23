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
import { crmCampaignNoRecipients } from '@/src/errors/app-error'
import { lead } from '@/src/lib/__tests__/ai-tools-crm.fixtures'
import { crmCampaignProposeLaunchTool } from '@/src/lib/ai/tools/crm/campaign-launch'
import { crmListLeadsTool } from '@/src/lib/ai/tools/crm/leads'
import {
  crmAddLeadsToListTool,
  crmCreateMailingListTool,
} from '@/src/lib/ai/tools/crm/mailing-list-write'
import type {
  AiChatRequest,
  AiChatResponse,
  AiProvider,
  AiStreamChunk,
  AiToolCall,
} from '@/src/lib/ai/types'
import { err, ok } from '@/src/lib/result'
import type { SteelAiStreamEvent } from '@/types/steel-ai'

const tools = vi.hoisted(() => ({ list: [] as unknown[] }))

vi.mock('@/src/services/crm-mailing-list.service', () => ({
  CrmMailingListService: {
    list: vi.fn(),
    create: vi.fn(),
    addMember: vi.fn(),
  },
}))
vi.mock('@/src/services/crm-lead.service', () => ({
  CrmLeadService: { getById: vi.fn(), list: vi.fn() },
}))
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
  CrmCampaignRepository: { listByWorkspace: vi.fn() },
}))

vi.mock('../steel-agent-chat', () => ({ resolveChatAgent: vi.fn() }))
vi.mock('../steel-agent-system', () => ({ ensureSystemAgent: vi.fn() }))
vi.mock('../steel-ai-mention.service')
vi.mock('@/src/lib/ai/campaign/draft-prompt', () => ({
  campaignDraftForPrompt: async () => '',
}))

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
import { CrmLeadService } from '@/src/services/crm-lead.service'
import { CrmMailingListService } from '@/src/services/crm-mailing-list.service'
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


const lists = vi.mocked(CrmMailingListService)
const crmLeads = vi.mocked(CrmLeadService)
const launchService = vi.mocked(CrmCampaignLaunchService)
const campaignRepo = vi.mocked(CrmCampaignRepository)

const LIST = {
  id: 'ml1',
  name: 'Piloto',
  description: null,
  rating: null,
  archivedAt: null,
  memberCount: 1,
  workspaceId: 'ws1',
  createdById: 'u1',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
}

const PLAN = {
  campaignId: 'camp1',
  name: 'qa-e2e-camp',
  channels: ['WHATSAPP' as const],
  lists: 1,
  messages: 1,
  reach: { email: null, whatsapp: { reachable: 1, optedOut: 0, missing: 0 } },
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

const DRAFT = {
  id: 'camp1',
  name: 'qa-e2e-camp',
  status: 'DRAFT',
  createdById: 'u1',
  updatedAt: new Date('2026-12-22T10:00:00.000Z'),
}

beforeEach(() => {
  vi.clearAllMocks()
  tools.list = [
    crmCreateMailingListTool,
    crmAddLeadsToListTool,
    crmCampaignProposeLaunchTool,
    crmListLeadsTool,
  ]
  lists.list.mockResolvedValue(ok([LIST]))
  lists.create.mockResolvedValue(ok(LIST))
  lists.addMember.mockResolvedValue(ok({} as never))
  crmLeads.getById.mockResolvedValue(
    ok(lead({ id: 'l1', name: 'Ana', phones: ['5513991279910'] })),
  )
  crmLeads.list.mockResolvedValue(
    ok([lead({ id: 'l1', name: 'Ana', phones: ['5513991279910'] })]),
  )
  campaignRepo.listByWorkspace.mockResolvedValue(ok([DRAFT] as never))
  launchService.plan.mockResolvedValue(ok(PLAN))
})

const pendingPreview = () =>
  pendingRepo.create.mock.calls.map((c) => c[0].preview as { title: string })

describe('Steel AI list flow in AGENT mode (fake model)', () => {
  it('proposes the new list as a card and creates nothing before confirm', async () => {
    setup({
      rounds: [
        {
          response: {
            toolCalls: [
              call('c1', 'crm_create_mailing_list', { name: 'Clientes VIP' }),
            ],
          },
        },
        { response: { text: 'Proposta pronta.' } },
      ],
      conversationOverrides: { mode: 'AGENT', title: 'x' },
    })

    const events = await send({ content: 'cria a lista Clientes VIP' })

    expect(types(events)).toContain('action.pending')
    expect(pendingPreview()[0].title).toContain('Clientes VIP')
    expect(lists.create).not.toHaveBeenCalled()
  })

  it.each([
    'crie a lista qa-lista-a',
    'cria uma lista chamada qa-lista-c',
  ])('offers the list tools and not the lead search for "%s"', async (text) => {
    const fake = setup({
      rounds: [
        {
          response: {
            toolCalls: [
              call('c1', 'crm_create_mailing_list', { name: 'qa-lista-a' }),
            ],
          },
        },
        { response: { text: 'Proposta pronta.' } },
      ],
      conversationOverrides: { mode: 'AGENT', title: 'x' },
    })

    const events = await send({ content: text })

    const offered = (fake.requests[0]?.tools ?? []).map((t) => t.name)
    expect(offered).toContain('crm_create_mailing_list')
    expect(offered).toContain('crm_add_leads_to_list')
    expect(offered).not.toContain('crm_list_leads')
    expect(offered).not.toContain('ws_search')
    expect(types(events)).toContain('action.pending')
    expect(lists.create).not.toHaveBeenCalled()
  })

  it('proposes adding a lead given by phone, with no lead search first', async () => {
    const fake = setup({
      rounds: [
        {
          response: {
            toolCalls: [
              call('c1', 'crm_add_leads_to_list', {
                listName: 'Piloto',
                leads: ['5513991279910'],
              }),
            ],
          },
        },
        { response: { text: 'Proposta pronta.' } },
      ],
      conversationOverrides: { mode: 'AGENT', title: 'x' },
    })

    const events = await send({
      content: 'adicione o lead de telefone 5513991279910 à lista Piloto',
    })

    const offered = (fake.requests[0]?.tools ?? []).map((t) => t.name)
    expect(offered).toContain('crm_add_leads_to_list')
    expect(offered).not.toContain('crm_list_leads')
    expect(types(events)).toContain('action.pending')
    expect(pendingPreview()[0].title).toContain('Piloto')
    expect(lists.addMember).not.toHaveBeenCalled()
  })

  it('proposes adding an existing lead without adding it before confirm', async () => {
    setup({
      rounds: [
        {
          response: {
            toolCalls: [
              call('c1', 'crm_add_leads_to_list', {
                listName: 'Piloto',
                leadIds: ['l1'],
              }),
            ],
          },
        },
        { response: { text: 'Proposta pronta.' } },
      ],
      conversationOverrides: { mode: 'AGENT', title: 'x' },
    })

    const events = await send({ content: 'adiciona a Ana na lista Piloto' })

    expect(types(events)).toContain('action.pending')
    expect(pendingPreview()[0].title).toContain('Piloto')
    expect(lists.addMember).not.toHaveBeenCalled()
  })

  it('shows the launch card of an own draft by name with 1 recipient, sending nothing', async () => {
    setup({
      rounds: [
        {
          response: {
            toolCalls: [
              call('c1', 'crm_campaign_propose_launch', {
                campaignName: 'qa-e2e-camp',
              }),
            ],
          },
        },
        { response: { text: 'Confirme na tela.' } },
      ],
      conversationOverrides: { mode: 'AGENT', title: 'x' },
    })

    const events = await send({ content: 'dispara a campanha qa-e2e-camp' })

    expect(types(events)).toContain('action.pending')
    expect(pendingPreview()[0].title).toContain('1 destinatário(s)')
    expect(launchService.plan).toHaveBeenCalledWith('u1', 'ws1', 'camp1')
    expect(launchService.launch).not.toHaveBeenCalled()
    const shown = JSON.stringify(events)
    expect(shown).not.toContain('Não consegui aplicar esse filtro')
  })

  it('refuses the launch of a campaign nobody can receive, with no card', async () => {
    launchService.plan.mockResolvedValue(err(crmCampaignNoRecipients()))
    setup({
      rounds: [
        {
          response: {
            toolCalls: [
              call('c1', 'crm_campaign_propose_launch', {
                campaignName: 'qa-e2e-camp',
              }),
            ],
          },
        },
        { response: { text: 'Ninguém pode receber.' } },
      ],
      conversationOverrides: { mode: 'AGENT', title: 'x' },
    })

    const events = await send({ content: 'dispara a campanha qa-e2e-camp' })

    expect(types(events)).not.toContain('action.pending')
    expect(pendingRepo.create).not.toHaveBeenCalled()
    expect(launchService.launch).not.toHaveBeenCalled()
  })
})
