import type { z } from 'zod'
import {
  draftsNamed,
  namedDraftRefusal,
} from '@/src/lib/ai/campaign/named-draft'
import {
  formatCampaignStart,
  parseCampaignScheduledAt,
} from '@/src/lib/crm-campaign/schedule'
import { ok } from '@/src/lib/result'
import { SaveCrmCampaignDraftSchema } from '@/src/schemas/crm-campaign.schema'
import { CrmCampaignRepository } from '@/src/repositories/crm-campaign.repository'
import { CrmMailingListRepository } from '@/src/repositories/crm-mailing-list.repository'
import { WhatsAppTemplateRepository } from '@/src/repositories/whatsapp-template.repository'
import { CrmCampaignDraftService } from '@/src/services/crm-campaign-draft.service'
import type { AiToolContext, AnySteelAiTool, SteelAiTool } from '../types'
import { describeCampaignIssues } from './campaign-issues'
import { afterFields, zodParser } from './shared'

/**
 * Campaign draft of the campaign-by-conversation flow (ADR 0078). Saves or
 * edits a DRAFT CRM campaign (ADR 0065); it sends, schedules and launches
 * nothing. Starting the dispatch is a separate step with its own human
 * confirmation (PR 3c), where the number/template quality gate runs
 * (ADR 0070).
 */

/** Keeps the guided flow going: the model must open the next card itself. */
const NEXT_STEP =
  'PRÓXIMO PASSO: abra agora, nesta mesma resposta, o cartão do que falta (ask_user_choice), sem esperar o usuário pedir. Remetente e base legal só se definem na tela da campanha: diga isso uma vez, em uma frase, e não bloqueie o resto.'

const CHANNEL_LABEL = { WHATSAPP: 'WhatsApp', EMAIL: 'E-mail' } as const

export const crmCampaignSaveDraftTool: SteelAiTool<
  z.output<typeof SaveCrmCampaignDraftSchema>
> = {
  name: 'crm_campaign_save_draft',
  label: 'Salvando rascunho de campanha',
  module: 'CRM',
  kind: 'CREATE',
  annotations: { destructiveHint: false },
  description:
    'Cria ou atualiza o RASCUNHO de uma campanha do CRM; nada é enviado. Criar: name e channel (WHATSAPP ou EMAIL) ou channels com os dois (WhatsApp exige o módulo Comunicação). Editar: campaignId (ou campaignName) e só o que muda. Público: mailingListIds com ids REAIS das listas (mailingListId; NUNCA invente: pergunte por cartão). Conteúdo: template ou texto do canal. Link opcional: formId OU externalUrl. Cadência: sendIntervalSeconds, janela, sendWeekdaysOnly, maxAttemptsPerLead, stopOnReply. Agendar: scheduledAt. Retorna o que falta.',
  parameters: {
    type: 'object',
    properties: {
      campaignId: {
        type: 'string',
        description: 'Rascunho existente a editar (omita para criar).',
      },
      campaignName: {
        type: 'string',
        description: 'Nome citado de campanha existente, sem id.',
      },
      name: { type: 'string', description: 'Nome da campanha (ao criar).' },
      channel: {
        type: 'string',
        enum: ['WHATSAPP', 'EMAIL'],
        description: 'Canal da campanha (obrigatório ao criar).',
      },
      channels: {
        type: 'array',
        items: { type: 'string', enum: ['WHATSAPP', 'EMAIL'] },
        minItems: 1,
        maxItems: 2,
        description:
          'Canais da campanha (campanha multicanal: os dois). O primeiro sai primeiro. Tem prioridade sobre channel.',
      },
      mailingListIds: {
        type: 'array',
        items: { type: 'string' },
        description:
          'Ids reais das listas (do Apollo ou do erro); nunca invente.',
      },
      whatsappConnectionId: { type: 'string' },
      whatsappTemplateId: { type: 'string' },
      whatsappText: {
        type: 'string',
        description: 'Texto do WhatsApp (conexões sem template).',
      },
      emailSubject: { type: 'string' },
      emailPreheader: { type: 'string' },
      emailTemplateId: { type: 'string' },
      formId: { type: 'string', description: 'Link: formulário de destino.' },
      externalUrl: {
        type: 'string',
        description: 'Link: página externa http(s) de destino.',
      },
      utmMedium: { type: 'string' },
      sendIntervalSeconds: {
        type: 'integer',
        minimum: 5,
        maximum: 120,
        description: 'Segundos entre duas mensagens de WhatsApp.',
      },
      sendWindowStartHour: { type: 'integer', minimum: 0, maximum: 23 },
      sendWindowEndHour: { type: 'integer', minimum: 1, maximum: 24 },
      sendWeekdaysOnly: { type: 'boolean' },
      maxAttemptsPerLead: { type: 'integer', minimum: 1, maximum: 50 },
      stopOnReply: { type: 'boolean' },
      scheduledAt: {
        type: ['string', 'null'],
        description:
          'Início ISO 8601 com fuso (-03:00 se omitido), do "Agora"; vago: pergunte. null limpa.',
      },
    },
    additionalProperties: false,
  },
  permission: { resource: 'email', action: 'CREATE' },
  parse: zodParser(SaveCrmCampaignDraftSchema),
  async inheritArgs(ctx, args) {
    const said =
      typeof args.campaignName === 'string' ? args.campaignName.trim() : ''
    if (!said) return args
    // The NAMED draft always wins over an id (e.g. the draft in focus). One
    // match replaces the id; none or several drop it, so the call is refused
    // and the model asks, instead of editing the wrong campaign.
    const found = await draftsNamed(ctx, said)
    const id = found?.length === 1 ? found[0]?.id : undefined
    return { ...args, campaignId: id }
  },
  async preview(ctx, args) {
    if (!args.campaignId && args.campaignName) {
      return namedDraftRefusal(ctx, args.campaignName)
    }
    if (typeof args.scheduledAt === 'string') {
      const when = parseCampaignScheduledAt(args.scheduledAt)
      if (!when.ok) return when
    }
    const creating = !args.campaignId
    const names = await namesOf(ctx.workspaceId, args)
    const current = await currentName(ctx, args.campaignId)
    return ok({
      title: creating
        ? `Criar rascunho da campanha “${args.name}”`
        : `Atualizar o rascunho da campanha${current ? ` “${current}”` : ''}`,
      summary: args.scheduledAt
        ? 'Só salva o rascunho com a data de início: nada é enviado agora. O agendamento só vale quando o disparo for confirmado, em um passo separado.'
        : 'Só salva o rascunho: nada é enviado nem agendado. O disparo é um passo separado, com confirmação própria.',
      fields: afterFields([
        ['Campanha', current],
        ['Nome', args.name],
        ['Canal', channelsLabel(args)],
        ['Listas', names.lists],
        ['Template WhatsApp', names.template],
        ['Texto WhatsApp', args.whatsappText],
        ['Assunto do e-mail', args.emailSubject],
        ['Template de e-mail', args.emailTemplateId],
        ['Link', args.externalUrl ?? args.formId],
        ['Intervalo (s)', args.sendIntervalSeconds],
        ['Janela de envio (h)', windowOf(args)],
        ['Só dias úteis', args.sendWeekdaysOnly],
        ['Início', startOf(args.scheduledAt)],
      ]),
      target: {
        type: 'crm_campaign',
        ...(args.campaignId ? { id: args.campaignId } : {}),
        label: args.name ?? current ?? 'Rascunho de campanha',
      },
    })
  },
  async execute(ctx, args) {
    if (!args.campaignId && args.campaignName) {
      return namedDraftRefusal(ctx, args.campaignName)
    }
    const saved = await CrmCampaignDraftService.save(
      ctx.actorId,
      ctx.workspaceId,
      args,
    )
    if (!saved.ok) return saved
    const { id, name, created, issues } = saved.value
    const start = args.scheduledAt
      ? ` Início guardado: ${formatCampaignStart(args.scheduledAt)}; só agenda quando o usuário confirmar o disparo (crm_campaign_propose_launch).`
      : ''
    return ok({
      data: saved.value,
      summary: `${created ? 'Rascunho criado' : 'Rascunho atualizado'}: “${name}”.${start} ${
        issues.length > 0
          ? `Falta para iniciar:\n${describeCampaignIssues(issues)}\n${NEXT_STEP}`
          : 'Pronto para iniciar o disparo (outro passo, com confirmação).'
      }`,
      target: { type: 'crm_campaign', id, label: name },
    })
  },
}

/** Name of the draft being edited, so the card says WHICH campaign. */
async function currentName(
  ctx: AiToolContext,
  campaignId: string | undefined,
): Promise<string | null> {
  if (!campaignId) return null
  const found = await CrmCampaignRepository.findById(
    campaignId,
    ctx.workspaceId,
  )
  return found.ok ? found.value.name : null
}

/** Human names for the preview; falls back to the id when not found. */
async function namesOf(
  workspaceId: string,
  args: { mailingListIds?: string[]; whatsappTemplateId?: string },
): Promise<{ lists: string[] | undefined; template: string | undefined }> {
  const lists = args.mailingListIds
    ? await Promise.all(
        args.mailingListIds.map(async (id) => {
          const found = await CrmMailingListRepository.findById(id, workspaceId)
          return found.ok ? found.value.name : id
        }),
      )
    : undefined
  let template = args.whatsappTemplateId
  if (template) {
    const found = await WhatsAppTemplateRepository.findById(
      template,
      workspaceId,
    )
    if (found.ok && found.value) template = found.value.name
  }
  return { lists, template }
}

function channelsLabel(args: {
  channel?: 'WHATSAPP' | 'EMAIL'
  channels?: ('WHATSAPP' | 'EMAIL')[]
}): string | null {
  const list = args.channels ?? (args.channel ? [args.channel] : [])
  return list.length > 0 ? list.map((c) => CHANNEL_LABEL[c]).join(' e ') : null
}

function startOf(value: string | null | undefined): string | null {
  if (value === undefined) return null
  if (value === null) return 'Sem data (inicia ao confirmar)'
  return formatCampaignStart(value)
}

function windowOf(args: {
  sendWindowStartHour?: number
  sendWindowEndHour?: number
}): string | null {
  if (args.sendWindowStartHour === undefined) return null
  return `${args.sendWindowStartHour}h–${args.sendWindowEndHour ?? '?'}h`
}

export const CRM_CAMPAIGN_DRAFT_TOOLS: AnySteelAiTool[] = [
  crmCampaignSaveDraftTool,
]
