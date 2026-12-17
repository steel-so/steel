import { z } from 'zod'
import { auditMutation } from '@/lib/axiom/audit'
import { aiToolNotAllowed, validationError } from '@/src/errors/app-error'
import { err, ok } from '@/src/lib/result'
import {
  STEEL_AGENT_DEFAULT_TIMEZONE,
  steelAgentTriggerProblem,
} from '@/src/lib/steel-agents/schedule'
import { CreateAiSkillSchema } from '@/src/schemas/ai-skill.schema'
import { UpdateSteelAgentSchema } from '@/src/schemas/steel-agent.schema'
import { AiSkillService } from '@/src/services/ai-skill.service'
import { SteelAgentService } from '@/src/services/steel-agent.service'
import { zodParser } from './crm/shared'
import type { AiToolContext, AnySteelAiTool, SteelAiTool } from './types'

/**
 * Self-management of a custom agent, inside its own chat (2.7). The agent
 * can save a skill and set its routine. Memory is the `memory_save` tool.
 *
 * Both are ordinary write tools: the runtime turns them into an
 * AiPendingAction that the person confirms (ADR 0018) and the services
 * enforce governance (ADR 0020: who may edit the agent, the kill switch) and
 * write the audit trail, always with the permissions of the user chatting.
 * They only exist in an agent chat (`ctx.chatAgentId`) and are not part of
 * `STEEL_AI_TOOLS`: they never show up in the agent builder or MCP.
 */

const NOT_IN_AGENT_CHAT =
  'Esta ferramenta só funciona na conversa de um agente.'

function chatAgentOf(ctx: AiToolContext): string | null {
  return ctx.chatAgentId ?? null
}

const SaveSkillArgs = z.object({
  slug: z.string().trim().min(1).max(41),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(300),
  instructions: z.string().trim().min(1).max(8000),
  scope: z.enum(['personal', 'workspace']).default('personal'),
})
type SaveSkillArgsT = z.output<typeof SaveSkillArgs>

export const agentSaveSkillTool: SteelAiTool<SaveSkillArgsT> = {
  name: 'agent_save_skill',
  label: 'Criando skill do agente',
  module: null,
  kind: 'CREATE',
  annotations: { destructiveHint: false },
  description:
    'Cria uma skill (instruções reutilizáveis, chamadas por /comando) para ESTE agente, com a confirmação da pessoa. Use quando o usuário pedir para o agente aprender um jeito de fazer algo que se repete. slug em minúsculas com hífens; scope personal (só dele) ou workspace (para todos, só administradores).',
  parameters: {
    type: 'object',
    properties: {
      slug: {
        type: 'string',
        description: 'Comando, sem a barra (ex.: "resumo-diario").',
      },
      name: { type: 'string', description: 'Nome curto da skill.' },
      description: {
        type: 'string',
        description: 'Quando usar a skill (uma frase).',
      },
      instructions: {
        type: 'string',
        description: 'O passo a passo que o agente deve seguir.',
      },
      scope: { type: 'string', enum: ['personal', 'workspace'] },
    },
    required: ['slug', 'name', 'description', 'instructions'],
    additionalProperties: false,
  },
  parse: zodParser(SaveSkillArgs),
  async preview(ctx, args) {
    if (!chatAgentOf(ctx)) return err(aiToolNotAllowed(NOT_IN_AGENT_CHAT))
    return ok({
      title: `Criar a skill /${args.slug}`,
      summary: args.description,
      fields: [
        { label: 'Nome', after: args.name },
        {
          label: 'Quem usa',
          after: args.scope === 'workspace' ? 'Todo o workspace' : 'Só você',
        },
        { label: 'Instruções', after: args.instructions.slice(0, 500) },
      ],
      target: { type: 'ai_skill', label: args.name },
    })
  },
  async execute(ctx, args) {
    const agentId = chatAgentOf(ctx)
    if (!agentId) return err(aiToolNotAllowed(NOT_IN_AGENT_CHAT))
    const dto = CreateAiSkillSchema.safeParse({
      scope: args.scope === 'workspace' ? 'WORKSPACE' : 'PERSONAL',
      slug: args.slug,
      name: args.name,
      description: args.description,
      instructions: args.instructions,
      agentId,
    })
    if (!dto.success) {
      return err(
        validationError(
          'Argumentos inválidos para a ferramenta',
          dto.error.issues,
        ),
      )
    }
    const created = await AiSkillService.create(
      ctx.actorId,
      ctx.workspaceId,
      dto.data,
    )
    if (!created.ok) return created
    return ok({
      summary: `Skill /${created.value.slug} criada`,
      data: { id: created.value.id, slug: created.value.slug },
      target: {
        type: 'ai_skill',
        id: created.value.id,
        label: created.value.name,
      },
    })
  },
}

const SetRoutineArgs = z
  .object({
    cron: z.string().trim().min(1).max(120),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(STEEL_AGENT_DEFAULT_TIMEZONE),
    // Born paused: the person turns the routine on in the Agents screen.
    enabled: z.boolean().default(false),
  })
  .superRefine((value, ctx) => {
    const problem = steelAgentTriggerProblem({
      triggerType: 'SCHEDULE',
      cron: value.cron,
      timezone: value.timezone,
      eventKey: null,
    })
    if (problem) {
      ctx.addIssue({ code: 'custom', path: ['cron'], message: problem })
    }
  })
type SetRoutineArgsT = z.output<typeof SetRoutineArgs>

export const agentSetRoutineTool: SteelAiTool<SetRoutineArgsT> = {
  name: 'agent_set_routine',
  label: 'Definindo rotina do agente',
  module: null,
  kind: 'UPDATE',
  annotations: { destructiveHint: true, idempotentHint: true },
  description:
    'Cria ou altera a rotina deste agente: ele passa a rodar sozinho num horário (cron de 5 campos, ex.: "0 9 * * 1-5" = dias úteis às 9h). Substitui a rotina anterior. Exige a confirmação da pessoa e a permissão de editar o agente. A rotina nasce PAUSADA (enabled false) e a pessoa a liga na tela do agente; só passe enabled true se ela pedir para já ligar. Pausar a rotina não impede a conversa.',
  parameters: {
    type: 'object',
    properties: {
      cron: {
        type: 'string',
        description: 'Cron de 5 campos: minuto hora dia mês dia-da-semana.',
      },
      timezone: {
        type: 'string',
        description: `Fuso horário IANA (padrão ${STEEL_AGENT_DEFAULT_TIMEZONE}).`,
      },
      enabled: { type: 'boolean', description: 'Rotina ativa (padrão false: nasce pausada).' },
    },
    required: ['cron'],
    additionalProperties: false,
  },
  parse: zodParser(SetRoutineArgs),
  async preview(ctx, args) {
    if (!chatAgentOf(ctx)) return err(aiToolNotAllowed(NOT_IN_AGENT_CHAT))
    return ok({
      title: 'Definir a rotina do agente',
      summary:
        'O agente passa a rodar sozinho neste horário, além de conversar. A rotina anterior é substituída.',
      fields: [
        { label: 'Horário (cron)', after: args.cron },
        { label: 'Fuso horário', after: args.timezone },
        { label: 'Situação', after: args.enabled ? 'Ativa' : 'Pausada' },
      ],
      target: { type: 'steel_agent', label: 'Rotina do agente' },
    })
  },
  async execute(ctx, args) {
    const agentId = chatAgentOf(ctx)
    if (!agentId) return err(aiToolNotAllowed(NOT_IN_AGENT_CHAT))
    const dto = UpdateSteelAgentSchema.safeParse({
      mode: 'BOTH',
      triggerType: 'SCHEDULE',
      cron: args.cron,
      timezone: args.timezone,
      enabled: args.enabled,
    })
    if (!dto.success) {
      return err(
        validationError(
          'Argumentos inválidos para a ferramenta',
          dto.error.issues,
        ),
      )
    }
    const updated = await SteelAgentService.update(
      ctx.actorId,
      ctx.workspaceId,
      agentId,
      dto.data,
    )
    if (!updated.ok) return updated
    auditMutation({
      entity: 'steel_agent',
      action: 'update',
      actorId: ctx.actorId,
      targetId: agentId,
      meta: {
        workspaceId: ctx.workspaceId,
        conversationId: ctx.conversationId,
      },
    })
    return ok({
      summary: args.enabled ? 'Rotina definida' : 'Rotina pausada',
      data: { agentId, cron: args.cron, timezone: args.timezone },
      target: { type: 'steel_agent', id: agentId, label: 'Rotina do agente' },
    })
  },
}

/** Tools offered only in the chat of a custom agent. */
export const AGENT_CHAT_TOOLS: readonly AnySteelAiTool[] = [
  agentSaveSkillTool,
  agentSetRoutineTool,
]
