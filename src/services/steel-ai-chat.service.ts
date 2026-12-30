import { createId } from '@paralleldrive/cuid2'
import type { AiConversation, ModuleKind, Prisma } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import { conflict } from '@/src/errors'
import { aiDisabled, aiToolNotAllowed } from '@/src/errors/app-error'
import {
  AI_ATTACHMENT_ACCEPT,
  AI_ATTACHMENT_MAX_DOCUMENT_BYTES,
  AI_ATTACHMENT_MAX_IMAGE_BYTES,
  AI_ATTACHMENT_MAX_PER_MESSAGE,
  buildUserContent,
} from '@/src/lib/ai/attachments'
import {
  CAMPAIGN_READ_CARD_TOOLS,
  readCampaignCard,
} from '@/src/lib/ai/campaign/campaign-card'
import { canReadCampaignDraft } from '@/src/lib/ai/campaign/draft-access'
import { campaignDraftForPrompt } from '@/src/lib/ai/campaign/draft-prompt'
import {
  ASK_USER_CHOICE_TOOL_NAME,
  readChoiceCard,
} from '@/src/lib/ai/choice-card'
import { memoryForPrompt } from '@/src/lib/ai/context/memory'
import {
  MEMORY_SAVE_TOOL_NAME,
  readMemoryRef,
} from '@/src/lib/ai/context/memory-tool-names'
import { STEEL_AI_MEMORY_TOOLS } from '@/src/lib/ai/context/memory-tools'
import { getSkillTool } from '@/src/lib/ai/context/skill-tool'
import {
  resolveSkillInvocation,
  skillsCatalogForPrompt,
} from '@/src/lib/ai/context/skills'
import {
  readCitations,
  STEEL_SEARCH_TOOL_NAME,
} from '@/src/lib/ai/knowledge/citations'
import {
  type AiReasoningEffort,
  findAiModel,
  isAiReasoningEffort,
} from '@/src/lib/ai/models'
import { providerFailureMessage } from '@/src/lib/ai/provider-failure'
import { addAiUsage, currentPeriodStart } from '@/src/lib/ai/quota'
import {
  capHistory,
  HISTORY_MAX_ROWS,
  toProviderHistory,
} from '@/src/lib/ai/steel-ai-history'
import { buildSteelAiSystemPrompt } from '@/src/lib/ai/steel-ai-prompt'
import { toolLoop } from '@/src/lib/ai/tool-loop'
import { AGENT_CHAT_TOOLS } from '@/src/lib/ai/tools/agent-self'
import { isAlwaysConfirmTool } from '@/src/lib/ai/tools/always-confirm'
import { CHOICE_AI_TOOLS } from '@/src/lib/ai/tools/ask-choice'
import {
  type AiToolAccess,
  availableTools,
  narrowToAgent,
  proposeWriteTool,
  resolveToolAccess,
  runReadTool,
  runTool,
  type SteelAiMode,
  simulateWriteTool,
  toolMeta,
  toToolSpecs,
} from '@/src/lib/ai/tools/registry'
import {
  estimateTokens,
  FIND_TOOLS_TOOL_NAME,
  findTools,
  pinnedToolsFromHistory,
  selectionSpecs,
  selectSteelAiTools,
} from '@/src/lib/ai/tools/selection'
import {
  serializeToolResult,
  toolErrorSummary,
} from '@/src/lib/ai/tools/tool-result'
import type { AiToolContext, AnySteelAiTool } from '@/src/lib/ai/tools/types'
import type {
  AiChatRequest,
  AiChatResponse,
  AiMessage,
  AiToolCall,
  AiToolSpec,
  AiUsageTokens,
} from '@/src/lib/ai/types'
import { err, ok, type Result } from '@/src/lib/result'
import {
  agentPromptSection,
  agentToolAllowlist,
} from '@/src/lib/steel-agents/chat'
import {
  ASK_AGENT_TOOL_NAME,
  askAgentToolSpec,
  mentionPromptSection,
} from '@/src/lib/steel-agents/mention'
import { isSystemAgent } from '@/src/lib/steel-agents/system-agent'
import { toAiToolCallDTO } from '@/src/mappers/ai-conversation.mapper'
import { toAiPendingActionDTO } from '@/src/mappers/ai-pending-action.mapper'
import { AiAttachmentRepository } from '@/src/repositories/ai-attachment.repository'
import {
  AiConversationRepository,
  AiMessageRepository,
  type CreateAiMessageInput,
} from '@/src/repositories/ai-conversation.repository'
import { AiUsageRepository } from '@/src/repositories/ai-settings.repository'
import type { SteelAgentWithRelations } from '@/src/repositories/steel-agent.repository'
import { UserRepository } from '@/src/repositories/user.repository'
import { UserPreferenceRepository } from '@/src/repositories/user-preference.repository'
import { WorkspaceRepository } from '@/src/repositories/workspace.repository'
import type { SendAiMessageInput } from '@/src/schemas/steel-ai.schema'
import type {
  AiCapabilitiesDTO,
  AiMessageDTO,
  AiModuleDTO,
  AiPendingActionDTO,
  AiToolCallDTO,
  SteelAiStreamEvent,
} from '@/types/steel-ai'
import { AiAttachmentService } from './ai-attachment.service'
import { checkSteelAiMode } from './ai-conversation.service'
import { listUsableAiModels } from './ai-model-options'
import { executeAutopilotWrite } from './ai-pending-action.service'
import { AiUsageService, type PreparedAiCall } from './ai-usage.service'
import { resolveChatAgent } from './steel-agent-chat'
import { ensureSystemAgent } from './steel-agent-system'
import { SteelAiChatTurn, stopSteelAiChatTurn } from './steel-ai-chat-turn'
import {
  type ResolvedChoiceAnswer,
  resolveChoiceAnswer,
} from './steel-ai-choice-answer'
import {
  type MentionTarget,
  SteelAiMentionService,
} from './steel-ai-mention.service'

/** Tool rounds per user message (the last one is forced to answer in text). */
export const STEEL_AI_MAX_TOOL_ROUNDS = 8

/** Read tools whose repeat in one request reuses the first result. */
/** JSON with sorted keys, so equal arguments give equal text. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
    return `{${entries.join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

const ONE_PER_TURN_TOOLS = new Set(['crm_apollo_preview_campaign'])

const DEFAULT_TIMEZONE = 'America/Sao_Paulo'
const MODULE_ORDER: ModuleKind[] = ['SERVICE_DESK', 'CRM', 'COMMUNICATION']

const REFUSAL_REPLY =
  'Não posso ajudar com esse pedido. Tente reformular a pergunta.'
const EMPTY_REPLY = 'Não consegui gerar uma resposta agora.'
const STOPPED_REPLY = 'Resposta interrompida.'
const STOPPED_NOTE =
  'A pessoa parou a resposta antes desta ferramenta; ela não foi executada.'
const STILL_ANSWERING =
  'O Steel AI ainda está terminando a resposta anterior desta conversa. Tente de novo em instantes.'
/** Identical read calls allowed in one request before the model is stopped. */
const MAX_IDENTICAL_READS = 2
const REPEATED_CALL_NOTE =
  'Você já fez esta mesma consulta nesta resposta. Use o resultado anterior para responder; se ela deu erro, explique o erro ao usuário em vez de repetir.'

/** Distinct Apollo previews allowed in one request (0 credit, but a loop). */
const MAX_PREVIEWS_PER_TURN = 1
const PREVIEW_LIMIT_NOTE =
  'Você já fez buscas Apollo suficientes nesta resposta. Não tente outros segmentos por conta própria: explique o resultado e, se o segmento não foi encontrado, pergunte ao usuário qual segmento ele quer.'

/** Shown when the model only opened the guided campaign card. */
const WIZARD_REPLY = 'Preencha o card abaixo para montar a campanha.'
/** Shown when the model only asked with a choice card. */
const CHOICE_REPLY = 'Responda no card abaixo para continuar.'
/** Sent (not persisted) when the model goes silent right after using tools. */
const CONTINUE_NUDGE =
  'Continue o fluxo agora: se faltar algo, abra o próximo cartão com ask_user_choice; se não faltar, resuma em uma frase. Não fique em silêncio.'
const PROVIDER_ERROR =
  'Não foi possível falar com o provedor de IA agora. Tente novamente em instantes.'
const PERSIST_ERROR =
  'Não foi possível salvar a conversa. Tente novamente em instantes.'
const PENDING_NOTE =
  'Proposta registrada e aguardando o usuário confirmar ou cancelar na tela. Não chame esta ferramenta de novo; responda em uma ou duas frases o que foi proposto.'
const EXTERNAL_PENDING_NOTE =
  'Proposta registrada e aguardando o usuário confirmar ou cancelar na tela: esta conversa leu conteúdo escrito por terceiros, e nesse caso a ação não roda sozinha. Não chame esta ferramenta de novo; diga em uma ou duas frases o que foi proposto e por que precisa de confirmação.'
const ROUND_LIMIT_NOTE =
  'Limite de etapas desta resposta atingido; a ferramenta não foi executada. Responda com o que já sabe.'
const TITLE_PROMPT =
  'Crie um título curto (no máximo 6 palavras) em português do Brasil para a conversa abaixo. Responda só com o título, sem aspas nem pontuação final.'

function sortModules(modules: ModuleKind[]): AiModuleDTO[] {
  return MODULE_ORDER.filter((m) => modules.includes(m))
}

/**
 * Module an interaction is billed to in `AiUsage.module`: the module of the
 * tools called in the turn. None (or only platform tools) → null; mixed →
 * the one with the most calls, ties going to the module used first.
 */
export function dominantModule(
  modules: (ModuleKind | null)[],
): ModuleKind | null {
  const counts = new Map<ModuleKind, number>()
  for (const module of modules) {
    if (module) counts.set(module, (counts.get(module) ?? 0) + 1)
  }
  let best: ModuleKind | null = null
  for (const [module, count] of counts) {
    // Map keeps insertion order, so `>` keeps the first module on a tie.
    if (best === null || count > (counts.get(best) as number)) best = module
  }
  return best
}

const ATTACHMENT_LIMITS: AiCapabilitiesDTO['attachments'] = {
  maxPerMessage: AI_ATTACHMENT_MAX_PER_MESSAGE,
  maxImageBytes: AI_ATTACHMENT_MAX_IMAGE_BYTES,
  maxDocumentBytes: AI_ATTACHMENT_MAX_DOCUMENT_BYTES,
  accept: AI_ATTACHMENT_ACCEPT,
}

/** System block for a skill invoked with "/<slug>". */
function skillSection(skill: {
  slug: string
  name: string
  instructions: string
}): string {
  return `Skill invocada pelo usuário: /${skill.slug} (${skill.name}). Siga estas instruções nesta resposta:\n${skill.instructions}`
}

/** Thrown inside the turn when a round cannot be persisted. */
class PersistError extends Error {}

function fallbackTitle(content: string): string {
  const oneLine = content.replace(/\s+/g, ' ').trim()
  return oneLine.length > 60 ? `${oneLine.slice(0, 57)}…` : oneLine
}

/**
 * What is kept of an answer cut by the person. The provider bills it but does
 * not say how much, so the tokens are estimated.
 */
function stoppedAnswer(request: AiChatRequest, text: string): AiChatResponse {
  const sent = request.messages.flatMap(({ content }) =>
    typeof content === 'string'
      ? [content]
      : content.flatMap((part) => (part.type === 'text' ? [part.text] : [])),
  )
  return {
    text,
    toolCalls: [],
    message: { role: 'assistant', content: text },
    usage: {
      inputTokens: estimateTokens(
        [request.system, JSON.stringify(request.tools), ...sent].join(''),
      ),
      outputTokens: estimateTokens(text),
    },
    stopReason: 'end',
  }
}

function cleanTitle(text: string): string {
  return text
    .replace(/^["'“”«»\s#*]+|["'“”«»\s.*]+$/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 80)
    .trim()
}

interface TurnInput {
  turn: SteelAiChatTurn
  actorId: string
  workspaceId: string
  conversation: AiConversation
  mode: SteelAiMode
  access: AiToolAccess
  call: PreparedAiCall
  system: string
  history: AiMessage[]
  /** User text (tool selection and title); may be empty with attachments. */
  content: string
  /** What the title is generated from when `content` is empty. */
  titleSource: string
  /** Model key kept on the conversation after the turn (null = the used one). */
  storedModelKey: string | null
  isFirstExchange: boolean
  /** Tools called/activated in the recent history, most recent first. */
  pinnedTools: string[]
  /** A campaign draft is in focus (the prompt names it): launch may follow. */
  campaignFocus?: boolean
  /** Earlier user messages, most recent first (module detection). */
  previousMessages: string[]
  /** Custom agent chat: only these tools are offered (null = the default). */
  toolAllowlist: Set<string> | null
  /**
   * Custom (non-system) agent of the chat: its own tools and memory. Null for
   * the Steel AI system agent, which behaves as the default assistant.
   */
  chatAgentId: string | null
  /** Reasoning effort of the agent (null = provider default). */
  reasoningEffort?: AiReasoningEffort | null
  /** Agents mentioned with "@" in this message (ADR 0081), already validated. */
  mentionTargets?: MentionTarget[]
  /** Agent of the chat that calls the mentioned ones (root of the chain). */
  caller?: { id: string; name: string }
}

async function generateTitle(
  input: TurnInput,
  reply: string,
  usage: AiUsageTokens,
): Promise<string> {
  try {
    const response = await input.call.provider.chat({
      model: input.call.model.model,
      system: TITLE_PROMPT,
      messages: [
        {
          role: 'user',
          content: `Usuário: ${input.titleSource.slice(0, 1_000)}\n\nAssistente: ${reply.slice(0, 1_000)}`,
        },
      ],
      maxTokens: 40,
    })
    addAiUsage(usage, response.usage)
    const title = cleanTitle(response.text)
    if (title) return title
  } catch (cause) {
    logger.warn(
      'steel_ai.title_failed',
      logFields({
        component: 'SteelAiChatService',
        workspaceId: input.workspaceId,
        conversationId: input.conversation.id,
        message: cause instanceof Error ? cause.message : String(cause),
      }),
    )
  }
  return fallbackTitle(input.titleSource)
}

async function* runTurn(
  input: TurnInput,
): AsyncGenerator<SteelAiStreamEvent, void, undefined> {
  const { conversation, call, turn } = input
  const messageId = createId()
  const startedAt = new Date()
  // Everything the caller may run; each round only *shows* a selection.
  const allowlist = input.toolAllowlist
  const tools = [
    ...availableTools(input.access, input.mode).filter(
      (tool) => !allowlist || allowlist.has(tool.name),
    ),
    // Self-management (save a skill, set the routine) and the agent's own
    // skills: only in an agent chat; the writes still need the person's
    // confirmation.
    ...(input.chatAgentId
      ? availableTools(input.access, input.mode, AGENT_CHAT_TOOLS)
      : []),
    ...(input.chatAgentId && !(allowlist?.has(getSkillTool.name) ?? false)
      ? availableTools(input.access, input.mode, [getSkillTool])
      : []),
    // Structured questions (ADR 0080): read-only, so offered in every mode
    // and to every chat, whatever the agent's tool allowlist.
    ...availableTools(input.access, input.mode, CHOICE_AI_TOOLS),
  ]
  // Memory tools run in every mode, without confirmation (metadata); in an
  // agent chat they read and write that agent's own memory.
  const memoryTools =
    input.access.memoryEnabled && !input.access.readOnly
      ? STEEL_AI_MEMORY_TOOLS
      : []
  const memorySpecs = toToolSpecs(memoryTools)
  const activated: string[] = []
  const mentionTargets = input.mentionTargets ?? []
  /** Mentioned agents already run in this turn, and the tokens they used. */
  const askedAgents: string[] = []
  let mentionTokens = 0
  /**
   * Tools offered so far in this turn, in the order they came in. The list
   * only grows: a different one costs the provider's cache of everything.
   */
  const offered = new Map<string, AiToolSpec>()
  const roundSpecs = () => {
    for (const spec of selectRound()) {
      if (!offered.has(spec.name)) offered.set(spec.name, spec)
    }
    return [...offered.values()]
  }
  const selectRound = () => [
    ...selectionSpecs(
      selectSteelAiTools({
        available: tools,
        message: input.content,
        previousMessages: input.previousMessages,
        campaignFocus: input.campaignFocus,
        pinned: [
          ...activated,
          ...[...toolNames].reverse(),
          ...input.pinnedTools,
        ],
      }),
    ),
    ...memorySpecs,
    ...(mentionTargets.length > 0 ? [askAgentToolSpec(mentionTargets)] : []),
  ]
  let maxSpecChars = 0
  const ctx: AiToolContext = {
    workspaceId: input.workspaceId,
    actorId: input.actorId,
    source: 'assistant',
    conversationId: conversation.id,
    ...(input.chatAgentId && { chatAgentId: input.chatAgentId }),
  }
  const messages: AiMessage[] = [...input.history]
  const usage: AiUsageTokens = { inputTokens: 0, outputTokens: 0 }
  const texts: string[] = []
  const toolCalls: AiToolCallDTO[] = []
  const pendingActions: AiPendingActionDTO[] = []
  /** Autopilot writes already executed in this turn. */
  const executedActions: AiPendingActionDTO[] = []
  /** Teste mode: writes simulated in this turn (nothing executed). */
  let simulatedCount = 0
  /** Every action of the turn (proposed or executed), in creation order. */
  const actions: AiPendingActionDTO[] = []
  const toolNames: string[] = []
  /** Module of every domain tool called (usage scope). */
  const toolModules: (ModuleKind | null)[] = []
  let firstRow = true

  yield { type: 'message.start', conversationId: conversation.id, messageId }

  const persist = async (rows: CreateAiMessageInput[]) => {
    const saved = await AiMessageRepository.createMany(
      rows.map((row, index) =>
        firstRow && index === 0 ? { ...row, id: messageId } : row,
      ),
    )
    if (!saved.ok) throw new PersistError(saved.error.message)
    firstRow = false
  }

  /** First result of the tools that run once per request. */
  const onePerTurn = new Map<string, { content: string; summary?: string }>()
  /** How many times each read call (name + arguments) ran in this request. */
  const readRuns = new Map<string, number>()
  /** Third-party content the model has read in this conversation (ADR 0091). */
  const externalSources = () => call.guard?.report.externalSources ?? []
  /** Executes one tool call (or turns a write into a pending action). */
  async function* handleToolCall(
    toolCall: AiToolCall,
    forceText: boolean,
  ): AsyncGenerator<
    SteelAiStreamEvent,
    { content: string; proposed: boolean; raw?: Prisma.InputJsonValue },
    undefined
  > {
    const running = toAiToolCallDTO(toolCall, toolMeta, 'running')
    yield { type: 'tool.start', call: running }
    toolNames.push(toolCall.name)

    const readExternal = externalSources().length > 0
    const memoryTool = memoryTools.find((t) => t.name === toolCall.name)
    // A fact every later chat will read must not come from third-party text
    // unseen: it goes through the same confirmation as a write.
    const memoryNeedsConfirmation =
      readExternal && memoryTool?.name === MEMORY_SAVE_TOOL_NAME
    const tool: AnySteelAiTool | undefined =
      tools.find((t) => t.name === toolCall.name) ??
      (memoryNeedsConfirmation ? memoryTool : undefined)
    let status: AiToolCallDTO['status'] = 'error'
    let summary: string | undefined
    let content: string
    let proposed = false
    let memory: AiToolCallDTO['memory']
    let simulation: AiToolCallDTO['simulation']
    let citations: AiToolCallDTO['citations']
    let campaignCard: AiToolCallDTO['campaignCard']
    let choiceCard: AiToolCallDTO['choiceCard']
    /** Options offered by `ask_user_choice`, kept to revalidate the answer. */
    let raw: Prisma.InputJsonValue | undefined
    // Teste: every write — memory included — is simulated here, on the
    // server; `execute` is never reached for it.
    const simulated =
      input.mode === 'TEST'
        ? (memoryTool ?? (tool && tool.kind !== 'READ' ? tool : undefined))
        : undefined

    if (await turn.stopped()) {
      content = serializeToolResult({
        status: 'error',
        error: { code: 'STOPPED', message: STOPPED_NOTE },
      })
      summary = 'Não executada'
    } else if (forceText) {
      content = serializeToolResult({
        status: 'error',
        error: { code: 'ROUND_LIMIT', message: ROUND_LIMIT_NOTE },
      })
      summary = 'Não executada'
    } else if (
      toolCall.name === ASK_AGENT_TOOL_NAME &&
      mentionTargets.length > 0 &&
      input.caller
    ) {
      const run = await SteelAiMentionService.ask({
        actorId: input.actorId,
        workspaceId: input.workspaceId,
        conversationId: conversation.id,
        caller: input.caller,
        targets: mentionTargets,
        args: toolCall.arguments,
        isTest: input.mode === 'TEST',
        chatMode: input.mode,
        asked: [...askedAgents],
        spentTokens: mentionTokens,
        externalSources: externalSources(),
        signal: turn.signal,
      })
      content = run.content
      status = run.ok ? 'done' : 'error'
      summary = run.summary
      mentionTokens += run.tokens
      if (run.agentId) askedAgents.push(run.agentId)
    } else if (toolCall.name === FIND_TOOLS_TOOL_NAME) {
      const found = findTools(tools, toolCall.arguments)
      activated.unshift(...found.names)
      content = serializeToolResult({
        status: 'done',
        origin: 'internal',
        summary: found.summary,
        data: found.data,
      })
      status = 'done'
      summary = found.summary
    } else if (simulated) {
      if (simulated.module) toolModules.push(simulated.module)
      const run = await simulateWriteTool(simulated, ctx, toolCall.arguments, {
        actorId: input.actorId,
      })
      content = run.content
      if (run.ok) {
        simulatedCount++
        simulation = run.simulation
        status = 'simulated'
        summary = run.simulation.preview.title
      } else {
        summary = toolErrorSummary(run.error)
      }
    } else if (memoryTool && !memoryNeedsConfirmation) {
      const run = await runTool(memoryTool, ctx, toolCall.arguments)
      content = run.content
      status = run.ok ? 'done' : 'error'
      summary = run.ok ? run.output.summary : toolErrorSummary(run.error)
      if (run.ok) memory = readMemoryRef(run.output.data) ?? undefined
    } else if (!tool) {
      const error = aiToolNotAllowed(
        'Ferramenta indisponível neste modo ou para o seu perfil',
      )
      content = serializeToolResult({
        status: 'error',
        error: { code: error.code, message: error.message },
      })
      summary = error.message
    } else if (tool.kind === 'READ') {
      toolModules.push(tool.module)
      // Same name and arguments (any key order) count as one identical call;
      // an identical Apollo preview reuses its first result in this request.
      const runKey = `${tool.name}:${stableJson(toolCall.arguments)}`
      const seen = readRuns.get(runKey) ?? 0
      readRuns.set(runKey, seen + 1)
      const reused = onePerTurn.get(runKey)
      if (
        ONE_PER_TURN_TOOLS.has(tool.name) &&
        !reused &&
        onePerTurn.size >= MAX_PREVIEWS_PER_TURN
      ) {
        content = serializeToolResult({
          status: 'error',
          error: { code: 'PREVIEW_LIMIT', message: PREVIEW_LIMIT_NOTE },
        })
        summary = toolErrorSummary({
          code: 'PREVIEW_LIMIT',
          message: PREVIEW_LIMIT_NOTE,
        })
      } else if (seen >= MAX_IDENTICAL_READS) {
        // A loop on the same call (long chats): stop it and make the model
        // answer with what it already has.
        content = serializeToolResult({
          status: 'error',
          error: { code: 'REPEATED_CALL', message: REPEATED_CALL_NOTE },
        })
        summary = 'Consulta repetida'
      } else if (reused) {
        content = reused.content
        status = 'done'
        summary = reused.summary
      } else {
        const run = await runReadTool(tool, ctx, toolCall.arguments)
        content = run.content
        status = run.ok ? 'done' : 'error'
        summary = run.ok ? run.output.summary : toolErrorSummary(run.error)
        if (run.ok && tool.name === STEEL_SEARCH_TOOL_NAME) {
          const found = readCitations(run.output.data)
          if (found.length > 0) citations = found
        }
        if (run.ok && CAMPAIGN_READ_CARD_TOOLS.has(tool.name)) {
          campaignCard =
            readCampaignCard(tool.name, run.output.data) ?? undefined
        }
        if (run.ok && tool.name === ASK_USER_CHOICE_TOOL_NAME) {
          choiceCard = readChoiceCard(run.output.data) ?? undefined
          if (choiceCard) raw = run.output.data as Prisma.InputJsonValue
        }
        if (run.ok && ONE_PER_TURN_TOOLS.has(tool.name)) {
          onePerTurn.set(runKey, {
            content: run.content,
            summary: run.output.summary,
          })
        }
      }
    } else if (
      input.mode === 'AUTOPILOT' &&
      !readExternal &&
      !call.guard?.tainted() &&
      !isAlwaysConfirmTool(tool)
    ) {
      // The conversation read third-party content (ADR 0091), or the tool
      // always needs a click (ADR 0078): the write falls back to a
      // confirmation (branch below).
      toolModules.push(tool.module)
      const executed = await executeAutopilotWrite(
        tool,
        ctx,
        toolCall.arguments,
        { conversationId: conversation.id, toolCallId: toolCall.id },
      )
      if (executed.ok) {
        const dto = toAiPendingActionDTO(executed.value.action)
        executedActions.push(dto)
        actions.push(dto)
        yield { type: 'action.executed', action: dto }
        content = executed.value.content
        status = dto.status === 'EXECUTED' ? 'done' : 'error'
        summary =
          dto.status === 'EXECUTED'
            ? (dto.resultSummary ?? dto.preview.title)
            : (dto.error ?? dto.preview.title)
      } else {
        content = serializeToolResult({
          status: 'error',
          error: {
            code: executed.error.code,
            message: executed.error.message,
          },
        })
        summary = toolErrorSummary(executed.error)
      }
    } else {
      toolModules.push(tool.module)
      const action = await proposeWriteTool(tool, ctx, toolCall.arguments, {
        conversationId: conversation.id,
        toolCallId: toolCall.id,
      })
      if (action.ok) {
        const dto = toAiPendingActionDTO(action.value)
        pendingActions.push(dto)
        actions.push(dto)
        yield { type: 'action.pending', action: dto }
        content = serializeToolResult({
          status: 'pending_confirmation',
          actionId: dto.id,
          summary: dto.preview.title,
          note:
            readExternal && (input.mode === 'AUTOPILOT' || memoryTool)
              ? EXTERNAL_PENDING_NOTE
              : PENDING_NOTE,
        })
        status = 'pending_confirmation'
        summary = dto.preview.title
        proposed = true
      } else {
        content = serializeToolResult({
          status: 'error',
          error: { code: action.error.code, message: action.error.message },
        })
        summary = toolErrorSummary(action.error)
      }
    }

    const finished: AiToolCallDTO = {
      ...running,
      status,
      summary,
      ...(memory && { memory }),
      ...(simulation && { simulation }),
      ...(citations && { citations }),
      ...(campaignCard && { campaignCard }),
      ...(choiceCard && { choiceCard }),
    }
    toolCalls.push(finished)
    yield { type: 'tool.end', call: finished }
    return { content, proposed, ...(raw && { raw }) }
  }

  try {
    let stopAfterNextRound = false
    let nudged = false
    let roundText = ''
    let toolRows: CreateAiMessageInput[] = []

    /** Streams one answer; a stopped one ends with what was written so far. */
    async function* ask(
      request: AiChatRequest,
    ): AsyncGenerator<SteelAiStreamEvent, AiChatResponse, undefined> {
      let response: AiChatResponse | null = null
      let written = ''
      toolRows = []
      try {
        for await (const chunk of call.provider.chatStream(request)) {
          if (chunk.type === 'done') {
            response = chunk.response
            continue
          }
          if (!written && texts.length > 0) {
            yield { type: 'text.delta', delta: '\n\n' }
          }
          written += chunk.delta
          yield { type: 'text.delta', delta: chunk.delta }
        }
      } catch (cause) {
        if (!turn.signal.aborted) throw cause
        response = stoppedAnswer(request, written)
      }
      if (!response) throw new Error('Provider stream ended without a response')

      roundText = response.text
      if (!roundText && response.stopReason === 'refusal') {
        roundText = REFUSAL_REPLY
        yield {
          type: 'text.delta',
          delta: texts.length > 0 ? `\n\n${roundText}` : roundText,
        }
      }
      if (roundText) texts.push(roundText)
      return response
    }

    yield* toolLoop<SteelAiStreamEvent>({
      call,
      messages,
      usage,
      maxRounds: STEEL_AI_MAX_TOOL_ROUNDS,
      signal: turn.signal,
      prepare: () => {
        const specs = roundSpecs()
        maxSpecChars = Math.max(maxSpecChars, JSON.stringify(specs).length)
        return {
          system: input.system,
          tools: specs,
          forceText: stopAfterNextRound,
          ...(input.reasoningEffort && {
            reasoningEffort: input.reasoningEffort,
          }),
        }
      },
      ask,
      // Silent model right after a tool (e.g. the draft was saved): one nudge
      // to continue instead of ending the turn with an error message.
      insist: (response, { forceText }) => {
        const silent =
          texts.length === 0 &&
          response.toolCalls.length === 0 &&
          toolCalls.length > 0 &&
          !toolCalls.some((done) => done.choiceCard || done.campaignCard)
        if (!silent || nudged || forceText || turn.signal.aborted) return null
        nudged = true
        return CONTINUE_NUDGE
      },
      execute: async function* (toolCall, { forceText }) {
        const handled = yield* handleToolCall(toolCall, forceText)
        if (handled.proposed) stopAfterNextRound = true
        toolRows.push({
          conversationId: conversation.id,
          role: 'TOOL',
          toolCallId: toolCall.id,
          toolName: toolCall.name,
          content: handled.content,
          ...(handled.raw && { raw: handled.raw }),
        })
        return handled.content
      },
      onRoundEnd: async (response) => {
        if (!roundText && turn.signal.aborted && toolRows.length === 0) return
        await persist([
          {
            conversationId: conversation.id,
            role: 'ASSISTANT',
            content: roundText,
            ...(response.toolCalls.length > 0 && {
              toolCalls: response.toolCalls as unknown as Prisma.InputJsonValue,
            }),
            ...(response.message.raw && {
              raw: response.message.raw as unknown as Prisma.InputJsonValue,
            }),
            modelKey: call.model.key,
            inputTokens: response.usage.inputTokens,
            outputTokens: response.usage.outputTokens,
          },
          ...toolRows,
        ])
      },
    })

    if (texts.length === 0) {
      // A card is the answer: no error text.
      const wizardShown = toolCalls.some(
        (done) => done.campaignCard?.kind === 'campaign_wizard',
      )
      const reply = turn.signal.aborted
        ? STOPPED_REPLY
        : wizardShown
          ? WIZARD_REPLY
          : toolCalls.some((done) => done.choiceCard)
            ? CHOICE_REPLY
            : EMPTY_REPLY
      texts.push(reply)
      yield { type: 'text.delta', delta: reply }
      await persist([
        {
          conversationId: conversation.id,
          role: 'ASSISTANT',
          content: reply,
          modelKey: call.model.key,
        },
      ])
    }
  } catch (cause) {
    const persistFailure = cause instanceof PersistError
    logger.error(
      persistFailure ? 'steel_ai.persist_failed' : 'steel_ai.provider_failed',
      logFields(
        {
          component: 'SteelAiChatService',
          workspaceId: input.workspaceId,
          conversationId: conversation.id,
          message: cause instanceof Error ? cause.message : String(cause),
        },
        {
          model: call.model.key,
          // Where it was thrown (provider, tool plumbing or card readers).
          stack:
            cause instanceof Error
              ? cause.stack?.split('\n').slice(0, 6).join(' | ')
              : undefined,
          errorName: cause instanceof Error ? cause.name : typeof cause,
          status:
            typeof (cause as { status?: unknown })?.status === 'number'
              ? (cause as { status: number }).status
              : undefined,
        },
      ),
    )
    // What was consumed before the failure still counts against the quota.
    await AiUsageService.record(call, {
      workspaceId: input.workspaceId,
      userId: input.actorId,
      usage,
      scope: {
        module: dominantModule(toolModules),
        conversationId: conversation.id,
      },
    })
    yield persistFailure
      ? { type: 'error', code: 'DATABASE_ERROR', message: PERSIST_ERROR }
      : {
          type: 'error',
          code: 'AI_PROVIDER_UNAVAILABLE',
          message: providerFailureMessage(cause, PROVIDER_ERROR),
        }
    return
  }

  const reply = texts.join('\n\n')

  if (input.isFirstExchange && !conversation.title) {
    const title = turn.signal.aborted
      ? fallbackTitle(input.titleSource)
      : await generateTitle(input, reply, usage)
    const won = await AiConversationRepository.setTitleIfEmpty(
      conversation.id,
      title,
    )
    if (won.ok && won.value) yield { type: 'conversation.title', title }
  }

  await AiUsageService.record(call, {
    workspaceId: input.workspaceId,
    userId: input.actorId,
    usage,
    scope: {
      module: dominantModule(toolModules),
      conversationId: conversation.id,
    },
  })
  // Keeps the user's pick even when this turn fell back to another model.
  const touched = await AiConversationRepository.update(conversation.id, {
    modelKey: input.storedModelKey ?? call.model.key,
  })
  if (!touched.ok) {
    logger.warn(
      'steel_ai.touch_failed',
      logFields({
        component: 'SteelAiChatService',
        workspaceId: input.workspaceId,
        conversationId: conversation.id,
      }),
    )
  }

  logger.info(
    'steel_ai.turn_completed',
    logFields(
      {
        component: 'SteelAiChatService',
        workspaceId: input.workspaceId,
        conversationId: conversation.id,
      },
      {
        mode: input.mode,
        model: call.model.key,
        tools: toolNames,
        pendingActions: pendingActions.length,
        autopilotActions: executedActions.length,
        simulatedActions: simulatedCount,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        maxToolSpecChars: maxSpecChars,
      },
    ),
  )

  const message: AiMessageDTO = {
    id: messageId,
    conversationId: conversation.id,
    role: 'ASSISTANT',
    content: reply,
    toolCalls,
    pendingActions: actions,
    attachments: [],
    createdAt: startedAt.toISOString(),
  }
  yield { type: 'message.end', message, usage: { ...usage } }
}

export const SteelAiChatService = {
  /**
   * What the chat screen may offer: the switches (AI, agent mode,
   * Autopilot), modules, the default and pickable models, attachment limits
   * and the quota. Answers even with the AI switched off (`aiEnabled: false`)
   * so the screen can explain why.
   */
  async capabilities(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<AiCapabilitiesDTO>> {
    const access = await resolveToolAccess(actorId, workspaceId)
    if (!access.ok) return access

    const [resolved, usage] = await Promise.all([
      AiUsageService.resolveModel(workspaceId, 'STEEL_ASSISTANT', actorId),
      AiUsageRepository.sumSince(workspaceId, currentPeriodStart()),
    ])
    if (!resolved.ok) return resolved
    if (!usage.ok) return usage

    const { aiEnabled, autopilotEnabled, readOnly } = access.value
    const agentModeEnabled = access.value.agentModeEnabled && !readOnly
    return ok({
      aiEnabled,
      agentModeEnabled,
      autopilotEnabled: agentModeEnabled && autopilotEnabled,
      modules: sortModules(access.value.modules),
      modelKey: aiEnabled ? (resolved.value.model?.key ?? null) : null,
      models: aiEnabled
        ? await listUsableAiModels(resolved.value.settings)
        : [],
      attachments: ATTACHMENT_LIMITS,
      quota: {
        usedUsd: Math.round(usage.value.costUsd * 100) / 100,
        quotaUsd: resolved.value.settings.monthlyQuotaUsd,
      },
    })
  },

  /**
   * Sends a user message and returns the turn as a stream of events.
   * Everything that can fail *before* the model is called (membership,
   * switches, conversation ownership, mode, attachments, provider/quota)
   * comes back as a Result error so the route answers with a JSON envelope;
   * once the stream starts, failures are `error` events.
   *
   * Model: the one asked in this message, else the conversation's pick,
   * else the user preference / workspace default — any of them that is no
   * longer usable is skipped (the pick stays saved on the conversation).
   */
  async sendMessage(
    actorId: string,
    workspaceId: string,
    conversationId: string,
    input: SendAiMessageInput,
  ): Promise<Result<AsyncIterable<SteelAiStreamEvent>>> {
    const access = await resolveToolAccess(actorId, workspaceId)
    if (!access.ok) return access
    if (!access.value.aiEnabled) return err(aiDisabled())

    const conversation = await AiConversationRepository.findById(
      conversationId,
      workspaceId,
      actorId,
    )
    if (!conversation.ok) return conversation

    // Conversation with a custom agent: its instructions and model apply;
    // its memory is its own and the default skills stay out of its prompt.
    // A chat without an agent (legacy row) is a chat with the Steel AI system
    // agent (ADR 0079). The system agent obeys the same switches but keeps the
    // default prompt, tools, model and memory: only custom agents change them.
    if (conversation.value.archivedAt) {
      return err(conflict('Esta conversa é histórico e está somente leitura.'))
    }
    // An answer to a choice card is revalidated against the options saved with
    // the question; the text sent is rebuilt from them, never the client's.
    let choice: ResolvedChoiceAnswer | null = null
    if (input.choiceAnswer) {
      const resolved = await resolveChoiceAnswer(conversationId, {
        ...input.choiceAnswer,
        optionIds: input.choiceAnswer.optionIds ?? [],
      })
      if (!resolved.ok) return resolved
      choice = resolved.value
    }
    const content = choice ? choice.content : (input.content?.trim() ?? '')
    let chatAgentRowId = conversation.value.agentId
    if (!chatAgentRowId) {
      const system = await ensureSystemAgent(workspaceId)
      if (!system.ok) return system
      chatAgentRowId = system.value.id
    }
    const chatAgent = await resolveChatAgent(workspaceId, chatAgentRowId)
    if (!chatAgent.ok) return chatAgent
    // "@" mentions (ADR 0081): validated before anything is saved or called.
    let mentionTargets: MentionTarget[] = []
    if (!choice && input.mentions && input.mentions.length > 0) {
      const resolved = await SteelAiMentionService.resolve(
        actorId,
        workspaceId,
        chatAgentRowId,
        input.mentions,
      )
      if (!resolved.ok) return resolved
      mentionTargets = resolved.value
    }
    const agent: SteelAgentWithRelations | null = isSystemAgent(chatAgent.value)
      ? null
      : chatAgent.value

    // Mode: the one asked in this message (Teste, run for real), else the
    // agent's default, else the conversation's own. Always checked against
    // the workspace switches; Autopilot never skips the always-confirm tools.
    const toolAccess = narrowToAgent(access.value, agent)
    const asked: SteelAiMode =
      input.mode ?? agent?.chatMode ?? conversation.value.mode
    const mode =
      toolAccess.readOnly && asked !== 'TEST' ? ('EXPLORE' as const) : asked
    const allowed = checkSteelAiMode(toolAccess, mode)
    if (!allowed.ok) return allowed

    const attachments = await AiAttachmentService.loadForSend(
      actorId,
      conversationId,
      input.attachmentIds ?? [],
    )
    if (!attachments.ok) return attachments

    const prepared = await AiUsageService.prepare(
      workspaceId,
      'STEEL_ASSISTANT',
      actorId,
      agent
        ? [agent.modelKey]
        : [
            // The system agent's saved model is its configuration (ADR
            // 0079); the allow-list check in `prepare` still decides.
            ...(isSystemAgent(chatAgent.value) && chatAgent.value.modelKey
              ? [chatAgent.value.modelKey]
              : []),
            input.modelKey,
            conversation.value.modelKey,
          ],
    )
    if (!prepared.ok) return prepared

    const ctx: AiToolContext = {
      workspaceId,
      actorId,
      source: 'assistant',
      conversationId,
      ...(agent && { chatAgentId: agent.id }),
    }
    const [user, workspace, preference, recent, invocation, catalog, memory] =
      await Promise.all([
        UserRepository.findById(actorId),
        WorkspaceRepository.findById(workspaceId),
        UserPreferenceRepository.findByUserId(actorId),
        AiMessageRepository.listRecent(conversationId, HISTORY_MAX_ROWS),
        // A picked label is data: it never invokes a skill ("/slug").
        choice
          ? Promise.resolve({ skill: null, content })
          : resolveSkillInvocation(ctx, content),
        skillsCatalogForPrompt(ctx),
        memoryForPrompt(ctx),
      ])
    if (!user.ok) return user
    if (!workspace.ok) return workspace
    if (!recent.ok) return recent
    // The draft in focus: made by THIS chat (its card/save call is in the
    // history), never one that another chat created meanwhile.
    const campaignDraft = canReadCampaignDraft(toolAccess)
      ? await campaignDraftForPrompt(
          workspaceId,
          actorId,
          new Date(),
          conversationId,
        )
      : ''

    const changed: { mode?: SteelAiMode; modelKey?: string } = {}
    if (mode !== conversation.value.mode) changed.mode = mode
    // Only catalog keys are kept; anything else just falls back.
    if (
      !agent &&
      input.modelKey &&
      input.modelKey !== conversation.value.modelKey &&
      findAiModel(input.modelKey)
    ) {
      changed.modelKey = input.modelKey
    }
    if (changed.mode || changed.modelKey) {
      const switched = await AiConversationRepository.update(
        conversationId,
        changed,
      )
      if (!switched.ok) return switched
      auditMutation({
        entity: 'ai_conversation',
        action: 'update',
        actorId,
        targetId: conversationId,
        meta: { workspaceId, fields: Object.keys(changed), ...changed },
      })
    }

    const userRow = {
      conversationId,
      role: 'USER' as const,
      content,
      ...(choice && { raw: choice.raw }),
      ...(!choice &&
        mentionTargets.length > 0 && {
          raw: {
            mentions: mentionTargets.map((t) => ({
              agentId: t.ref.agentId,
              name: t.ref.name,
            })),
          },
        }),
    }
    const turn = await SteelAiChatTurn.claim(conversationId)
    if (!turn) return err(conflict(STILL_ANSWERING))
    // A choice answer is written under a lock on the question's TOOL row, so
    // two concurrent answers cannot both land (the second gets a CONFLICT).
    const saved = choice
      ? await AiMessageRepository.createChoiceAnswer(
          choice.toolMessageId,
          userRow,
        )
      : await AiMessageRepository.createMany([userRow])
    if (!saved.ok) {
      await turn.release()
      return saved
    }
    const userMessage = Array.isArray(saved.value)
      ? saved.value[0]
      : saved.value
    if (attachments.value.length > 0) {
      const bound = await AiAttachmentRepository.attachToMessage(
        attachments.value.map((a) => a.id),
        userMessage.id,
      )
      if (!bound.ok) {
        await turn.release()
        return bound
      }
    }

    const capped = capHistory(recent.value)
    const notes = await AiAttachmentService.historyNotes(
      capped.filter((row) => row.role === 'USER').map((row) => row.id),
    )

    const skill = invocation.skill
    const typedText =
      skill && !invocation.content.trim()
        ? `Execute a skill /${skill.slug}.`
        : invocation.content
    const modelText = choice?.note
      ? `${typedText}\n\n${choice.note}`
      : typedText
    const timezone = preference.ok
      ? preference.value.timezone
      : DEFAULT_TIMEZONE
    const system = buildSteelAiSystemPrompt({
      userName: user.value.name,
      workspaceName: workspace.value.name,
      timezone,
      modules: toolAccess.modules,
      mode,
      // Only the system agent's chat has the Ask | Build selector.
      modeSelector: !agent,
      sections: [
        agent ? agentPromptSection(agent) : '',
        skill ? skillSection(skill) : '',
        catalog,
        memory,
        campaignDraft,
        mentionPromptSection(mentionTargets),
      ],
    })

    const effort = agent?.reasoningEffort
    return ok(
      turn.hold(
        runTurn({
          turn,
          actorId,
          workspaceId,
          conversation: conversation.value,
          mode,
          access: toolAccess,
          call: prepared.value,
          system,
          history: toProviderHistory(
            capped,
            buildUserContent(modelText, attachments.value),
            notes,
            { timezone, sentAt: userMessage.createdAt },
          ),
          content: modelText,
          titleSource:
            content || attachments.value.map((a) => a.filename).join(', '),
          storedModelKey: agent
            ? null
            : (changed.modelKey ?? conversation.value.modelKey ?? null),
          isFirstExchange: !recent.value.some((row) => row.role === 'USER'),
          pinnedTools: pinnedToolsFromHistory(capped),
          campaignFocus: campaignDraft !== '',
          previousMessages: capped
            .filter((row) => row.role === 'USER')
            .map((row) => row.content)
            .reverse(),
          toolAllowlist: agent ? agentToolAllowlist(agent) : null,
          chatAgentId: agent?.id ?? null,
          reasoningEffort: isAiReasoningEffort(effort) ? effort : null,
          mentionTargets,
          caller: { id: chatAgent.value.id, name: chatAgent.value.name },
        }),
      ),
    )
  },

  /**
   * Stops the answer being written in a conversation. `stopped: true` means
   * it ended and nothing else will be written; a tool that was already
   * running is allowed to finish first.
   */
  async stop(
    actorId: string,
    workspaceId: string,
    conversationId: string,
  ): Promise<Result<{ stopped: boolean }>> {
    const conversation = await AiConversationRepository.findById(
      conversationId,
      workspaceId,
      actorId,
    )
    if (!conversation.ok) return conversation
    return ok({ stopped: await stopSteelAiChatTurn(conversationId) })
  },
}
