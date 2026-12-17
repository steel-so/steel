import type { z } from 'zod'
import { validationError } from '@/src/errors'
import { err, ok, type Result } from '@/src/lib/result'
import { ProposeCrmCampaignLaunchSchema } from '@/src/schemas/crm-campaign.schema'
import { CrmCampaignService } from '@/src/services/crm-campaign.service'
import {
  CAMPAIGN_OPT_IN_NOTICE,
  CrmCampaignLaunchService,
} from '@/src/services/crm-campaign-launch.service'
import type {
  CrmCampaignIssueDTO,
  CrmCampaignLaunchPlanDTO,
} from '@/types/crm-campaign'
import type { AnySteelAiTool, SteelAiTool } from '../types'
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
    'PROPÕE iniciar o disparo de um rascunho de campanha (WhatsApp com template aprovado ou e-mail). Não envia: cria uma pendência com o resumo final (destinatários, janela, ritmo, limite do plano, qualidade do número) que o usuário confirma, SEMPRE, até no Autopilot. Use SEMPRE o id devolvido por crm_campaign_save_draft (ou o de um rascunho da lista de erro), nunca o nome da campanha. Recusa se houver pendências no rascunho, número ou template vermelho, limite estourado ou ninguém alcançável.',
  parameters: {
    type: 'object',
    properties: {
      campaignId: { type: 'string', description:
          'Id do rascunho (devolvido por crm_campaign_save_draft), nunca o nome.' },
    },
    required: ['campaignId'],
    additionalProperties: false,
  },
  permission: { resource: 'email', action: 'EDIT' },
  parse: zodParser(ProposeCrmCampaignLaunchSchema),
  async preview(ctx, args) {
    const plan = await CrmCampaignLaunchService.plan(
      ctx.actorId,
      ctx.workspaceId,
      args.campaignId,
    )
    if (!plan.ok) return unknownDraftHint(ctx, refusal(plan))
    const p = plan.value
    return ok({
      title: `Iniciar o disparo da campanha “${p.name}” para ${p.messages} destinatário(s)`,
      summary: `Confirmar ENVIA as mensagens a pessoas de fora, respeitando descadastro, janela e ritmo. ${declarationOf(p)} ${CAMPAIGN_OPT_IN_NOTICE}`,
      fields: afterFields(fieldsOf(p)),
      target: { type: 'crm_campaign', id: p.campaignId, label: p.name },
    })
  },
  async execute(ctx, args) {
    const launched = await CrmCampaignLaunchService.launch(
      ctx.actorId,
      ctx.workspaceId,
      args.campaignId,
      // Only the human click on the card reaches `execute`; this is the
      // declaration the manual route takes in its body.
      { confirmLegalBasis: true },
    )
    if (!launched.ok) return unknownDraftHint(ctx, refusal(launched))
    const { id, name, status, messages } = launched.value
    return ok({
      data: launched.value,
      summary: `Disparo ${status === 'SCHEDULED' ? 'agendado' : 'iniciado'}: “${name}”, ${messages} destinatário(s). O envio segue a janela e o ritmo da campanha.`,
      target: { type: 'crm_campaign', id, label: name },
    })
  },
}

/** Drafts named in the refusal for an unknown campaign id (a reasonable cap). */
const DRAFT_HINT_LIMIT = 10

/**
 * An id that is unknown (or not a DRAFT) is refused with the workspace's own
 * drafts (name and id only, no contact data), in the pattern of the draft
 * tool's list check, so the model picks one instead of passing the name.
 */
async function unknownDraftHint<T>(
  ctx: { actorId: string; workspaceId: string },
  result: Result<T>,
): Promise<Result<T>> {
  if (
    result.ok ||
    (result.error.code !== 'CRM_CAMPAIGN_NOT_FOUND' &&
      result.error.code !== 'CRM_CAMPAIGN_LOCKED')
  ) {
    return result
  }
  const campaigns = await CrmCampaignService.list(ctx.actorId, ctx.workspaceId)
  if (!campaigns.ok) return result
  const drafts = campaigns.value
    .filter((c) => c.status === 'DRAFT')
    .slice(0, DRAFT_HINT_LIMIT)
    .map((c) => ({ id: c.id, name: c.name }))
  const hint =
    drafts.length > 0
      ? ` Rascunhos disponíveis: ${drafts.map((d) => `“${d.name}” (id ${d.id})`).join('; ')}.`
      : ' Não há rascunhos neste workspace; salve um com crm_campaign_save_draft.'
  return err(
    validationError(
      `Rascunho de campanha não encontrado (ou já lançado): o campaignId deve ser o id devolvido por crm_campaign_save_draft ou o de um rascunho abaixo, nunca o nome. Nunca invente ids.${hint}`,
      { availableDrafts: drafts },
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
    ['Início', p.scheduledAt ?? 'Ao confirmar'],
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
