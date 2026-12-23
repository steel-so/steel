import type { z } from 'zod'
import { validationError } from '@/src/errors'
import { campaignStartedAt } from '@/src/lib/ai/campaign/draft-focus'
import {
  formatCampaignStart,
  parseCampaignScheduledAt,
} from '@/src/lib/crm-campaign/schedule'
import { err, ok, type Result } from '@/src/lib/result'
import { CrmCampaignRepository } from '@/src/repositories/crm-campaign.repository'
import { ProposeCrmCampaignLaunchSchema } from '@/src/schemas/crm-campaign.schema'
import { CrmCampaignService } from '@/src/services/crm-campaign.service'
import { CrmCampaignDraftService } from '@/src/services/crm-campaign-draft.service'
import {
  CAMPAIGN_OPT_IN_NOTICE,
  CrmCampaignLaunchService,
} from '@/src/services/crm-campaign-launch.service'
import type {
  CrmCampaignIssueDTO,
  CrmCampaignLaunchPlanDTO,
} from '@/types/crm-campaign'
import { MODEL_NOTE_MARK } from '../tool-result'
import type { AiToolContext, AnySteelAiTool, SteelAiTool } from '../types'
import { incompleteCampaignError } from './campaign-issues'
import { afterFields, zodParser } from './shared'

/**
 * Launch of a campaign draft (ADR 0078, confirmation 2). The model only
 * PROPOSES: the tool is on the always-confirm list, so a human click is
 * needed in any mode. `preview` validates every gate and shows the final
 * summary; `execute` (after the click) validates again and calls the
 * existing launch of the CRM campaign (ADR 0065), which applies the plan,
 * opt-out, window and pace.
 */

const CHANNEL_LABEL = { WHATSAPP: 'WhatsApp', EMAIL: 'E-mail' } as const

const QUALITY_LABEL = {
  GREEN: 'Alta (verde)',
  YELLOW: 'Média (amarela)',
  RED: 'Baixa (vermelha)',
  UNKNOWN: 'Desconhecida',
} as const

/** How far back "the draft I was building" still counts (the card saves it). */
const RECENT_DRAFT_MS = 24 * 60 * 60 * 1000

const NO_DRAFT_MESSAGE =
  'O usuário não tem rascunho PRÓPRIO para disparar (a campanha pode ser de outro membro, que precisa dispará-la). Não diga que a campanha não existe. Não peça o id ao usuário: se ele ainda não terminou a campanha, diga em uma frase que não há campanha pendente e pergunte se quer criar uma nova (abra o card) ou escolher outra; se ele já montou a campanha, salve o rascunho com crm_campaign_save_draft e proponha de novo; nunca mande "confirmar na tela" nem "concluir o card": não existe tela de confirmação sem esta ferramenta ter proposto o disparo; se houver mais de um rascunho possível ou o nome não bater com um único, pergunte qual campanha.'

const BASIS_LABEL: Record<string, string> = {
  CONSENT: 'Consentimento',
  LEGITIMATE_INTEREST: 'Legítimo interesse',
  CONTRACT: 'Execução de contrato',
}

export const crmCampaignProposeLaunchTool: SteelAiTool<
  z.output<typeof ProposeCrmCampaignLaunchSchema>
> = {
  name: 'crm_campaign_propose_launch',
  label: 'Propondo o disparo da campanha',
  module: 'CRM',
  kind: 'ACTION',
  customerFacing: true,
  annotations: { destructiveHint: false, openWorldHint: true },
  description:
    'SEMPRE use para disparar/enviar/agendar/executar campanha; startMode NOW (agora) ou SCHEDULED (com scheduledAt); sem a escolha do usuário, pergunte antes; não busque o rascunho antes, a ferramenta o acha sozinha. Só PROPÕE (não envia): cria a pendência com o resumo final (destinatários, janela, ritmo, limite, qualidade) que o usuário confirma, até no Autopilot. campaignId só com o id de crm_campaign_save_draft ou do card, nunca o nome; sem id, omita e passe campaignName se o usuário citou o nome. Nunca peça o id. Recusa se faltar algo ou ninguém for alcançável.',
  parameters: {
    type: 'object',
    properties: {
      campaignId: {
        type: 'string',
        description: 'Id do rascunho, nunca o nome. Omita se não tiver.',
      },
      campaignName: {
        type: 'string',
        description: 'Nome citado pelo usuário, se não houver id.',
      },
      startMode: { type: 'string', enum: ['NOW', 'SCHEDULED'] },
      scheduledAt: {
        type: 'string',
        description: 'Com SCHEDULED: ISO 8601 com fuso (-03:00), do "Agora".',
      },
    },
    additionalProperties: false,
  },
  permission: { resource: 'email', action: 'EDIT' },
  parse: zodParser(ProposeCrmCampaignLaunchSchema),
  async inheritArgs(ctx, args) {
    if (typeof args.campaignId === 'string' && args.campaignId.trim()) {
      return args
    }
    const id = await resolveDraftId(ctx, args.campaignName)
    if (!id) return args
    // The chosen start travels with the resolved id.
    const { startMode, scheduledAt } = args
    return {
      campaignId: id,
      ...(startMode !== undefined && { startMode }),
      ...(scheduledAt !== undefined && { scheduledAt }),
    }
  },
  async preview(ctx, args) {
    if (!args.campaignId) {
      const message = await noDraftMessage(ctx)
      return err(validationError(message))
    }
    const start = chosenStart(args)
    if (!start.ok) return start
    const plan = await CrmCampaignLaunchService.plan(
      ctx.actorId,
      ctx.workspaceId,
      args.campaignId,
    )
    if (!plan.ok) return unknownDraftHint(refusal(plan))
    // The chosen start is shown here and stored only on the click (execute).
    const p = {
      ...plan.value,
      scheduledAt: start.value?.toISOString() ?? null,
    }
    const when = p.scheduledAt ? formatCampaignStart(p.scheduledAt) : null
    const effect = when
      ? `Confirmar AGENDA o envio para ${when}: nessa hora as mensagens saem`
      : 'Confirmar ENVIA as mensagens AGORA'
    return ok({
      title: when
        ? `Agendar o disparo da campanha “${p.name}” para ${when} (${p.messages} destinatário(s))`
        : `Enviar agora a campanha “${p.name}” para ${p.messages} destinatário(s)`,
      summary: `${effect} a pessoas de fora, respeitando descadastro, janela e ritmo. ${declarationOf(p)} ${CAMPAIGN_OPT_IN_NOTICE}`,
      fields: afterFields(fieldsOf(p)),
      target: { type: 'crm_campaign', id: p.campaignId, label: p.name },
    })
  },
  async execute(ctx, args) {
    if (!args.campaignId) {
      const message = await noDraftMessage(ctx)
      return err(validationError(message))
    }
    // The card may sit pending past the start: the window is checked again,
    // so a schedule never turns into an immediate send behind the user's back.
    const start = chosenStart(args)
    if (!start.ok) return start
    // The start the draft had: put back if the launch is refused after this.
    const before = await CrmCampaignService.get(
      ctx.actorId,
      ctx.workspaceId,
      args.campaignId,
    )
    if (!before.ok) return unknownDraftHint(before)
    // Same path as crm_campaign_save_draft. NOW also clears an old start.
    const saved = await CrmCampaignDraftService.save(
      ctx.actorId,
      ctx.workspaceId,
      {
        campaignId: args.campaignId,
        scheduledAt: start.value?.toISOString() ?? null,
      },
    )
    if (!saved.ok) return unknownDraftHint(saved)
    const launched = await CrmCampaignLaunchService.launch(
      ctx.actorId,
      ctx.workspaceId,
      args.campaignId,
      // Only the human click on the card reaches `execute`; this is the
      // declaration the manual route takes in its body.
      { confirmLegalBasis: true },
    )
    if (!launched.ok) {
      // A refused launch (limit, pending item, red number) must not leave the
      // draft with a start the user never confirmed for it.
      await CrmCampaignService.update(
        ctx.actorId,
        ctx.workspaceId,
        args.campaignId,
        {
          scheduledAt: before.value.scheduledAt
            ? new Date(before.value.scheduledAt)
            : null,
        },
      )
      return unknownDraftHint(refusal(launched))
    }
    const { id, name, status, messages } = launched.value
    const at = start.value ? ` para ${formatCampaignStart(start.value)}` : ''
    return ok({
      data: launched.value,
      summary: `Disparo ${status === 'SCHEDULED' ? `agendado${at}` : 'iniciado'}: “${name}”, ${messages} destinatário(s). O envio segue a janela e o ritmo da campanha.`,
      target: { type: 'crm_campaign', id, label: name },
    })
  },
}

const ASK_START =
  `Falta escolher o início: enviar agora ou agendar.${MODEL_NOTE_MARK}Pergunte ao usuário com ask_user_choice: "Enviar agora ou agendar? Se agendar, que dia e hora?" (opções Agora e Agendar, allowOther para o horário). Depois chame de novo com startMode NOW, ou SCHEDULED e scheduledAt. Se ele já disse o horário ou "agora", não pergunte de novo.`

/**
 * The start the user chose: NOW (null) or a checked date. A proposal without
 * the choice is refused, so the model asks instead of guessing "now".
 */
function chosenStart(args: {
  startMode?: 'NOW' | 'SCHEDULED'
  scheduledAt?: string
}): Result<Date | null> {
  if (args.startMode === 'NOW') {
    if (args.scheduledAt === undefined) return ok(null)
    return err(
      validationError(
        `Não ficou claro se o disparo é agora ou agendado.${MODEL_NOTE_MARK}startMode NOW não leva scheduledAt. Se o usuário quer agendar, use startMode SCHEDULED com scheduledAt.`,
      ),
    )
  }
  if (args.startMode === 'SCHEDULED') {
    if (args.scheduledAt !== undefined) {
      return parseCampaignScheduledAt(args.scheduledAt)
    }
    return err(
      validationError(
        `Falta o dia e a hora do agendamento.${MODEL_NOTE_MARK}startMode SCHEDULED exige scheduledAt. Pergunte ao usuário o dia e a hora; não chute.`,
      ),
    )
  }
  return err(validationError(ASK_START))
}

function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

type DraftRow = {
  id: string
  name: string
  status: string
  createdById: string | null
  createdAt: Date
  updatedAt: Date
}

/** The DRAFTs the ACTOR created: nobody launches another member's campaign. */
function draftsOf(all: DraftRow[], actorId: string): DraftRow[] {
  return all.filter((c) => c.status === 'DRAFT' && c.createdById === actorId)
}

/**
 * The draft the user means when the model has no id, always among the DRAFTs
 * the ACTOR created: the one they NAMED (only if exactly one has that name)
 * or, with no name at all, the only one touched in the last 24 hours. A name
 * that normalizes to nothing (only symbols) is a name that matches nothing,
 * never "no name". With more than one candidate nothing is guessed (the model
 * asks which). The confirmation card still shows the name and recipients.
 */
async function resolveDraftId(
  ctx: AiToolContext,
  rawName: unknown,
): Promise<string | null> {
  const all = await CrmCampaignRepository.listByWorkspace(ctx.workspaceId)
  if (!all.ok) return null
  const mine = draftsOf(all.value, ctx.actorId)
  const said = typeof rawName === 'string' && rawName.trim() !== ''
  const name = said ? normalizeName(String(rawName)) : ''
  if (said && !name) return null
  const since = Date.now() - RECENT_DRAFT_MS
  const candidates = said
    ? mine.filter((c) => normalizeName(c.name) === name)
    : mine.filter((c) => c.updatedAt.getTime() >= since)
  if (candidates.length === 1) return candidates[0]?.id ?? null
  // No name and no single recent draft: the campaign this chat just created.
  return said ? null : createdInThisChat(ctx, mine)
}

/** Newest own draft made after this chat opened the card or saved one. */
async function createdInThisChat(
  ctx: AiToolContext,
  mine: DraftRow[],
): Promise<string | null> {
  if (!ctx.conversationId) return null
  const start = await campaignStartedAt({
    conversationId: ctx.conversationId,
    workspaceId: ctx.workspaceId,
    userId: ctx.actorId,
  })
  if (!start) return null
  const fresh = mine
    .filter((c) => c.createdAt.getTime() >= start.getTime())
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  return fresh[0]?.id ?? null
}

/** User text inside a tool message: one short line, no quotes. */
function safeName(name: string): string {
  return name
    .replace(/["\n\r]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
}

/**
 * Why no draft was resolved: the model gets the NAMES (never ids) of the
 * drafts the actor created, to ask which one; with none, it is told the user
 * has no draft of their own (someone else's campaign is not theirs to launch).
 */
async function noDraftMessage(ctx: AiToolContext): Promise<string> {
  const all = await CrmCampaignRepository.listByWorkspace(ctx.workspaceId)
  const names = all.ok
    ? draftsOf(all.value, ctx.actorId)
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .slice(0, 10)
        .map((c) => `"${safeName(c.name)}" (${shortDate(c.updatedAt)})`)
    : []
  if (!names.length) return NO_DRAFT_MESSAGE
  return `Rascunhos do próprio usuário, do mais recente: ${names.join(', ')}. Nenhum ou mais de um serve para este pedido: pergunte ao usuário qual enviar, mostrando o nome com a data, sem escolher por semelhança, e chame de novo com campaignName igual ao nome listado, sem alterar (não troque espaços por "_" nem invente regra de nome). Se dois tiverem o mesmo nome, peça para renomear um antes. Não peça o id ao usuário. Nunca mande "confirmar na tela": só existe confirmação depois que esta ferramenta propõe o disparo de um rascunho.`
}

/** "22/12 14:05" in the Brazilian time zone, to tell equal names apart. */
function shortDate(date: Date): string {
  return date
    .toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
    .replace(',', '')
}

/**
 * An id that is unknown (or not a DRAFT) is refused with a short pt-BR text.
 * The existing drafts are NOT listed: a list invites the model to pick one by
 * name similarity and propose launching a campaign the user never named.
 */
function unknownDraftHint<T>(result: Result<T>): Result<T> {
  if (
    result.ok ||
    (result.error.code !== 'CRM_CAMPAIGN_NOT_FOUND' &&
      result.error.code !== 'CRM_CAMPAIGN_LOCKED')
  ) {
    return result
  }
  return err(
    validationError(
      'Não achei essa campanha para disparar (ou ela já foi lançada). O id vem só de crm_campaign_save_draft nesta conversa, nunca do nome. Não escolha outra campanha por semelhança: se o usuário não pediu para enviar, não proponha o disparo; salve o rascunho e pergunte qual campanha ele quer enviar.',
    ),
  )
}

/** An incomplete draft is refused with each pending item and where to fix it. */
function refusal<T>(result: Result<T>): Result<T> {
  if (result.ok || result.error.code !== 'CRM_CAMPAIGN_INCOMPLETE') {
    return result
  }
  const details = result.error.details as
    | { issues?: CrmCampaignIssueDTO[] }
    | undefined
  if (!details?.issues?.length) return result
  return err(incompleteCampaignError(details.issues))
}

function fieldsOf(p: CrmCampaignLaunchPlanDTO): [string, unknown][] {
  const start = p.scheduledAt ? formatCampaignStart(p.scheduledAt) : null
  const { email, whatsapp } = p.reach
  const weekdays = p.sendWeekdaysOnly ? ' (só dias úteis)' : ''
  const window =
    p.sendWindowStartHour === null
      ? 'Sem janela definida'
      : `${p.sendWindowStartHour}h–${p.sendWindowEndHour ?? '?'}h${weekdays}`
  return [
    ['Canal', p.channels.map((c) => CHANNEL_LABEL[c])],
    ['Público', `${p.lists} lista(s)`],
    ['Destinatários', p.messages],
    ['WhatsApp alcançáveis', whatsapp?.reachable],
    ['E-mail alcançáveis', email?.reachable],
    [
      'Fora por descadastro',
      (whatsapp?.optedOut ?? 0) + (email?.optedOut ?? 0),
    ],
    ['Template WhatsApp', p.whatsappTemplate],
    ['Assunto do e-mail', p.emailSubject],
    ['Remetente do e-mail', p.emailFrom],
    ['Janela de envio', window],
    ['Intervalo (s)', p.sendIntervalSeconds],
    ['Início', start ?? 'Agora (ao confirmar)'],
    [
      'Limite do plano restante',
      p.planRemaining === null
        ? 'Sem limite aplicável'
        : `${p.planRemaining} mensagem(ns) de WhatsApp no mês`,
    ],
    ['Qualidade do número', p.numberQuality && QUALITY_LABEL[p.numberQuality]],
    [
      'Qualidade do template',
      p.templateQuality && QUALITY_LABEL[p.templateQuality],
    ],
    ['Base legal (WhatsApp)', basis(p.whatsappLegalBasis)],
    ['Base legal (e-mail)', basis(p.emailLegalBasis)],
  ]
}

/** What the click declares: the legal basis of each active channel. */
function declarationOf(p: CrmCampaignLaunchPlanDTO): string {
  const parts = [
    p.channels.includes('WHATSAPP') && `${basis(p.whatsappLegalBasis)} (WhatsApp)`,
    p.channels.includes('EMAIL') && `${basis(p.emailLegalBasis)} (e-mail)`,
  ].filter(Boolean)
  return `Ao confirmar, você declara a base legal ${parts.join(' e ')} para este envio.`
}

function basis(value: string | null): string | null {
  return value ? (BASIS_LABEL[value] ?? value) : null
}

export const CRM_CAMPAIGN_LAUNCH_TOOLS: AnySteelAiTool[] = [
  crmCampaignProposeLaunchTool,
]
