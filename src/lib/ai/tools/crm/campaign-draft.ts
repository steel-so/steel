import type { z } from 'zod'
import { ok } from '@/src/lib/result'
import { SaveCrmCampaignDraftSchema } from '@/src/schemas/crm-campaign.schema'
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
    'Cria ou atualiza o RASCUNHO de uma campanha do CRM; nada é enviado, agendado nem iniciado. Criar: name e channel (WHATSAPP ou EMAIL). Editar: campaignId e só o que muda. Público: mailingListIds (ids REAIS de listas do workspace, como o mailingListId devolvido pela importação do Apollo; NUNCA invente ou deduza ids: se não souber, não envie e pergunte; se a resposta listar as listas disponíveis, use um id delas antes de repetir). Conteúdo: template ou texto do canal. Link opcional: formId OU externalUrl. Cadência: sendIntervalSeconds, janela de envio, sendWeekdaysOnly, maxAttemptsPerLead, stopOnReply. Retorna issues: o que falta para iniciar o disparo, outro passo com confirmação própria.',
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
  async preview(_ctx, args) {
    const creating = !args.campaignId
    return ok({
      title: creating
        ? `Criar rascunho da campanha “${args.name}”`
        : 'Atualizar o rascunho da campanha',
      summary:
        'Só salva o rascunho: nada é enviado nem agendado. O disparo é um passo separado, com confirmação própria.',
      fields: afterFields([
        ['Nome', args.name],
        ['Canal', args.channel ? CHANNEL_LABEL[args.channel] : null],
        ['Listas', args.mailingListIds],
        ['Template WhatsApp', args.whatsappTemplateId],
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
          ? `Falta para iniciar:\n${describeCampaignIssues(issues)}`
          : 'Pronto para iniciar o disparo (outro passo, com confirmação).'
      }`,
      target: { type: 'crm_campaign', id, label: name },
    })
  },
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
