import { z } from 'zod'
import { ok } from '@/src/lib/result'
import type { AnySteelAiTool, SteelAiTool } from '../types'
import { zodParser } from './shared'

/**
 * Opens the guided campaign card (ADR 0085): one card with phases that keeps
 * its state on the client and in the draft, so the flow never depends on the
 * model chaining tools. Read-only: the card itself reads the options through
 * the CRM endpoints (RBAC per workspace) and only creates a DRAFT; nothing is
 * sent or scheduled. Chat-only (offered with the question tool), loaded on
 * demand by the words "campanha"/"disparo" or by `steel_find_tools`.
 */

export const CAMPAIGN_WIZARD_TOOL_NAME = 'crm_campaign_open_wizard'

const Args = z.object({
  campaignId: z.string().trim().min(1).max(64).optional(),
})

const WAIT_NOTE =
  'O card guiado da campanha foi exibido ao usuário. Pare agora: não faça perguntas em texto sobre a campanha nem chame outras ferramentas de campanha. O usuário preenche tudo no card. Depois, se ele pedir para enviar o rascunho, chame crm_campaign_propose_launch com o campaignId do rascunho (nunca mande "confirmar na tela" sem chamá-la).'

export const crmCampaignOpenWizardTool: SteelAiTool<z.output<typeof Args>> = {
  name: CAMPAIGN_WIZARD_TOOL_NAME,
  label: 'Abrindo o card da campanha',
  module: null,
  onDemand: true,
  kind: 'READ',
  description:
    'Criar campanha de e-mail ou WhatsApp: abre o card guiado (formato, templates, listas, nome) que monta só o RASCUNHO. Use sempre que o usuário pedir para criar uma campanha. campaignId só para retomar um rascunho.',
  parameters: {
    type: 'object',
    properties: {
      campaignId: { type: 'string', description: 'Rascunho a retomar.' },
    },
    additionalProperties: false,
  },
  permission: { resource: 'email', action: 'CREATE' },
  parse: zodParser(Args),
  async execute(_ctx, args) {
    return ok({
      data: { wizard: true, campaignId: args.campaignId ?? null },
      note: WAIT_NOTE,
      summary: 'Card da campanha exibido',
    })
  },
}

export const CAMPAIGN_WIZARD_TOOLS: AnySteelAiTool[] = [
  crmCampaignOpenWizardTool,
]
