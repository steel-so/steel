import { auditMutation } from '@/lib/axiom/audit'
import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import {
  forbidden,
  steelAgentsPaused,
  validationError,
} from '@/src/errors/app-error'
import { serializeToolResult } from '@/src/lib/ai/tools/tool-result'
import { err, ok, type Result } from '@/src/lib/result'
import {
  type DelegateTarget,
  MAX_DELEGATION_RESULT_CHARS,
  parseDelegateArgs,
} from '@/src/lib/steel-agents/delegation'
import {
  MAX_MENTIONS_PER_MESSAGE,
  MENTION_CHAIN_MAX_TOKENS,
  MENTION_CHILD_MAX_MS,
  MENTION_REFUSAL_MESSAGE,
  type MentionChatMode,
  type MentionRef,
  mentionBlockReason,
  mentionRefusal,
  mentionTriggerPayload,
  uniqueMentionIds,
} from '@/src/lib/steel-agents/mention'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import {
  SteelAgentDelegateRepository,
  SteelAgentRepository,
  SteelAgentRunRepository,
} from '@/src/repositories/steel-agent.repository'
import { SteelAgentPolicyRepository } from '@/src/repositories/steel-agent-governance.repository'
import { assertMember } from './authz'
import { canRunSteelAgent } from './steel-agent.service'
import { executeSteelAgentRun } from './steel-agent-runner'

/**
 * "@" mentions of agents in the Steel AI chat (ADR 0081): validation of the
 * mentioned agents before the model is called, and the child run behind the
 * `ask_agent` tool. Nothing here logs or audits message text.
 */

export interface MentionTarget extends DelegateTarget {
  /** Saved with the message, taken from the agent (never from the client). */
  ref: MentionRef
}

export interface AskAgentInput {
  /** Aborted when the person stops the answer. */
  signal?: AbortSignal
  actorId: string
  workspaceId: string
  conversationId: string
  /** Agent of the chat that is calling (root of the chain). */
  caller: { id: string; name: string }
  targets: MentionTarget[]
  /** Raw arguments the model sent to `ask_agent`. */
  args: Record<string, unknown>
  /** Teste mode: the child run only simulates its writes. */
  isTest: boolean
  /** Mode of the chat the person mentioned from. */
  chatMode: MentionChatMode
  /** Agents already asked in this turn. */
  asked: string[]
  /** Tokens spent by the child runs of this turn so far. */
  spentTokens: number
  /** Third-party content the chat had read when it called (ADR 0091). */
  externalSources: string[]
}

export interface AskAgentOutput {
  /** Serialized tool result for the model. */
  content: string
  ok: boolean
  /** Short pt-BR line for the transcript. */
  summary: string
  /** Tokens the child run (and what it delegated) used. */
  tokens: number
  /** Agent that was called, when the call got that far. */
  agentId?: string
}

const SUCCESS_STATUSES = new Set(['SUCCEEDED', 'WAITING_APPROVAL'])

function failure(
  code: string,
  message: string,
  extra: Partial<AskAgentOutput> = {},
): AskAgentOutput {
  return {
    content: serializeToolResult({
      status: 'error',
      error: { code, message },
    }),
    ok: false,
    summary: message,
    tokens: 0,
    ...extra,
  }
}

export const SteelAiMentionService = {
  /**
   * Validates the mentions of a message: the person may run each agent (owner or manager), the
   * emergency stop is off and every target exists in the workspace and can
   * be mentioned. Fails the whole message on the first problem. Never throws.
   */
  async resolve(
    actorId: string,
    workspaceId: string,
    chatAgentId: string,
    mentions: { agentId: string }[],
  ): Promise<Result<MentionTarget[]>> {
    const ids = uniqueMentionIds(mentions.map((m) => m.agentId))
    if (ids.length === 0) return ok([])
    if (ids.length > MAX_MENTIONS_PER_MESSAGE) {
      return err(
        validationError(
          `No máximo ${MAX_MENTIONS_PER_MESSAGE} agentes por mensagem`,
        ),
      )
    }
    const membership = await assertMember(actorId, workspaceId, {
      resource: 'steel-agents',
      action: 'VIEW',
    })
    if (!membership.ok) return membership
    const policy = await SteelAgentPolicyRepository.find(workspaceId)
    if (!policy.ok) return policy
    if (policy.value?.killedAt) return err(steelAgentsPaused())

    const targets: MentionTarget[] = []
    for (const id of ids) {
      const agent = await SteelAgentRepository.findById(id, workspaceId)
      if (!agent.ok) return agent
      // Same rule as the "Executar" button: owner or agent manager.
      if (!canRunSteelAgent(membership.value, agent.value, actorId)) {
        return err(
          forbidden(
            `Você só pode mencionar agentes que você executa (os seus ou, se gerencia agentes, qualquer um). "${agent.value.name}" não está nessa lista.`,
          ),
        )
      }
      const reason = mentionBlockReason(agent.value, chatAgentId)
      if (reason) return err(validationError(reason))
      // The run acts as the owner: someone who left cannot be mentioned.
      const owner = await MembershipRepository.findByUserAndWorkspace(
        agent.value.ownerId as string,
        workspaceId,
      )
      if (!owner.ok) return owner
      if (!owner.value) {
        return err(
          validationError(
            `O responsável pelo agente "${agent.value.name}" não é mais membro do workspace.`,
          ),
        )
      }
      targets.push({
        id: agent.value.id,
        name: agent.value.name,
        description: agent.value.description,
        ref: { agentId: agent.value.id, name: agent.value.name },
      })
    }
    return ok(targets)
  },

  /**
   * Runs one mentioned agent as a child run, inline, and returns what the
   * chat agent reads back. Every failure is an error result for the model:
   * the turn goes on. Never throws.
   */
  async ask(input: AskAgentInput): Promise<AskAgentOutput> {
    const parsed = parseDelegateArgs(input.args)
    const target = parsed
      ? input.targets.find((t) => t.id === parsed.agentId)
      : undefined
    if (!parsed || !target) {
      return failure(
        'AI_MENTION_REFUSED',
        'Agente de destino inválido ou não mencionado nesta mensagem.',
      )
    }
    const audit = (
      outcome: 'success' | 'failure',
      meta: Record<string, unknown>,
      reason?: string,
      runId?: string,
    ) =>
      auditMutation({
        entity: 'steel_agent_run',
        action: 'start',
        actorId: input.actorId,
        targetId: runId ?? null,
        outcome,
        ...(reason && { reason }),
        meta: {
          workspaceId: input.workspaceId,
          conversationId: input.conversationId,
          callerAgentId: input.caller.id,
          targetAgentId: target.id,
          via: 'mention',
          depth: 1,
          ...meta,
        },
      })

    const tokensLeft = MENTION_CHAIN_MAX_TOKENS - input.spentTokens
    const refusal = mentionRefusal({
      chain: [input.caller.id],
      targetId: target.id,
      asked: input.asked,
      tokensLeft,
    })
    if (refusal) {
      audit('failure', {}, refusal)
      return failure('AI_MENTION_REFUSED', MENTION_REFUSAL_MESSAGE[refusal], {
        agentId: target.id,
      })
    }

    // The run's preflight checks again what may have changed since the
    // message was validated: paused agent, emergency stop, quota, caps.
    const created = await SteelAgentRunRepository.create({
      workspaceId: input.workspaceId,
      agentId: target.id,
      triggerType: 'MANUAL',
      triggerPayload: mentionTriggerPayload({
        task: parsed.task,
        callerAgentId: input.caller.id,
        callerAgentName: input.caller.name,
        conversationId: input.conversationId,
        tokenBudget: tokensLeft,
        chatMode: input.chatMode,
        deadlineAt: Date.now() + MENTION_CHILD_MAX_MS,
      }),
      startedById: input.actorId,
      isTest: input.isTest,
      depth: 1,
      externalSources: input.externalSources,
    })
    if (!created.ok) {
      audit('failure', {}, created.error.code)
      return failure('AI_MENTION_FAILED', created.error.message, {
        agentId: target.id,
      })
    }
    const runId = created.value.id

    const outcome = await executeSteelAgentRun(runId, input.signal)
    const child = await SteelAgentRunRepository.findForExecution(runId)
    const below = await SteelAgentDelegateRepository.descendantTokens(runId)
    const run = child.ok ? child.value : null
    const tokens =
      (run?.inputTokens ?? 0) +
      (run?.outputTokens ?? 0) +
      (below.ok ? below.value : 0)
    const status = run?.status ?? 'FAILED'
    const text = (
      run?.summary ??
      run?.error ??
      (outcome.ok ? '' : outcome.error.message)
    ).slice(0, MAX_DELEGATION_RESULT_CHARS)

    if (!SUCCESS_STATUSES.has(status)) {
      audit('failure', { status, tokens }, status, runId)
      logger.info(
        'steel_ai.mention_failed',
        logFields(
          { component: 'SteelAiMentionService' },
          { runId, status, tokens },
        ),
      )
      return {
        ...failure(
          'AI_MENTION_FAILED',
          text || `O agente "${target.name}" não concluiu a tarefa.`,
          { agentId: target.id },
        ),
        tokens,
      }
    }
    audit('success', { status, tokens }, undefined, runId)
    return {
      content: serializeToolResult({
        status: 'done',
        origin: run?.externalSources.length === 0 ? 'internal' : 'external',
        summary: `${target.name} concluiu a tarefa`,
        data: {
          agente: target.name,
          situacao:
            status === 'WAITING_APPROVAL'
              ? 'Propôs ações que aguardam aprovação humana; elas ainda não foram executadas.'
              : 'Concluída',
          resumo: text,
        },
      }),
      ok: true,
      summary: `Consultou o agente “${target.name}”`,
      tokens,
      agentId: target.id,
    }
  },
}
