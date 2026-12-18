import type { z } from 'zod'
import { ok } from '@/src/lib/result'
import { SaveCrmCampaignDraftSchema } from '@/src/schemas/crm-campaign.schema'
import { CrmMailingListRepository } from '@/src/repositories/crm-mailing-list.repository'
import { WhatsAppTemplateRepository } from '@/src/repositories/whatsapp-template.repository'
import { CrmCampaignDraftService } from '@/src/services/crm-campaign-draft.service'
import type { AnySteelAiTool, SteelAiTool } from '../types'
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
    'Cria ou atualiza o RASCUNHO de uma campanha do CRM; nada é enviado nem agendado. Criar: name e channel (WHATSAPP ou EMAIL) ou channels com os dois (WhatsApp exige o módulo Comunicação). Editar: campaignId e só o que muda. Público: mailingListIds com ids REAIS das listas (mailingListId; NUNCA invente: pergunte por cartão). Conteúdo: template ou texto do canal. Link opcional: formId OU externalUrl. Cadência: sendIntervalSeconds, janela, sendWeekdaysOnly, maxAttemptsPerLead, stopOnReply. Retorna o que falta para iniciar e o próximo passo.',
  parameters: {
    type: 'object',
    properties: {
      campaignId: {
        type: 'string',
        description: 'Rascunho existente a editar (omita para criar).',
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
          'Ids reais das listas do público (nunca inventados): vêm da importação do Apollo ou da lista de listas devolvida no erro.',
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
    },
    additionalProperties: false,
  },
  permission: { resource: 'email', action: 'CREATE' },
  parse: zodParser(SaveCrmCampaignDraftSchema),
  async preview(ctx, args) {
    const creating = !args.campaignId
    const names = await namesOf(ctx.workspaceId, args)
    return ok({
      title: creating
        ? `Criar rascunho da campanha “${args.name}”`
        : 'Atualizar o rascunho da campanha',
      summary:
        'Só salva o rascunho: nada é enviado nem agendado. O disparo é um passo separado, com confirmação própria.',
      fields: afterFields([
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
      ]),
      target: {
        type: 'crm_campaign',
        ...(args.campaignId ? { id: args.campaignId } : {}),
        label: args.name ?? 'Rascunho de campanha',
      },
    })
  },
  async execute(ctx, args) {
    const saved = await CrmCampaignDraftService.save(
      ctx.actorId,
      ctx.workspaceId,
      args,
    )
    if (!saved.ok) return saved
    const { id, name, created, issues } = saved.value
    return ok({
      data: saved.value,
      summary: `${created ? 'Rascunho criado' : 'Rascunho atualizado'}: “${name}”. ${
        issues.length > 0
          ? `Falta para iniciar:\n${describeCampaignIssues(issues)}\n${NEXT_STEP}`
          : 'Pronto para iniciar o disparo (outro passo, com confirmação).'
      }`,
      target: { type: 'crm_campaign', id, label: name },
    })
  },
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
