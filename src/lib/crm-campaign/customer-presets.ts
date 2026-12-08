import {
  CRM_AT_RISK_DEFAULT_DAYS,
  type CrmCampaignCustomerFilters,
  type CrmCustomerCampaignPresetId,
} from '@/src/schemas/crm-customer-campaign.schema'

/**
 * Ready-made campaigns for customers (CRM > Campanhas > Campanhas de
 * clientes). Each one becomes a DRAFT with the audience filters, the send
 * rules (relationship purpose, e-mail then WhatsApp, stop on reply, attempt
 * cap) and suggested texts; nothing is sent until someone reviews and
 * launches it. Texts use the customer variables of the campaign e-mail
 * (`{{...}}`) and of the Z-API message (`{...}`).
 */

export interface CustomerCampaignPreset {
  id: CrmCustomerCampaignPresetId
  name: string
  description: string
  filters: CrmCampaignCustomerFilters
  emailSubject: string
  /** Paragraphs of the e-mail body, with `{{variables}}`. */
  emailParagraphs: string[]
  /** Z-API message, with `{variables}`. */
  whatsappText: string
  /** Hours the second channel waits after the first. */
  whatsappDelayHours: number
  maxAttemptsPerLead: number
}

const noFilters = () => ({
  statuses: [] as ('ACTIVE' | 'INACTIVE')[],
  productIds: [] as string[],
  accountOwnerIds: [] as string[],
})

export const CUSTOMER_CAMPAIGN_PRESETS: readonly CustomerCampaignPreset[] = [
  {
    id: 'winback-inactive',
    name: 'Recuperação de clientes inativos',
    description:
      'Clientes que ficaram inativos: e-mail primeiro e, dois dias depois, WhatsApp. Para de falar com quem responde.',
    filters: { ...noFilters(), statuses: ['INACTIVE'] },
    emailSubject: '{{primeiro_nome}}, sentimos a sua falta',
    emailParagraphs: [
      'Olá, {{primeiro_nome}}!',
      'Faz um tempo que não falamos sobre {{produto_contratado}} e queremos entender como podemos ajudar de novo.',
      'Se algo mudou ou ficou a desejar, responda este e-mail: a nossa equipe cuida do seu caso pessoalmente.',
    ],
    whatsappText:
      'Olá, {primeiro_nome}! Faz um tempo que não conversamos sobre {produto_contratado}. Posso ajudar a retomar? É só responder por aqui.',
    whatsappDelayHours: 48,
    maxAttemptsPerLead: 3,
  },
  {
    id: 'winback-expired-contract',
    name: 'Reativação por contrato vencido',
    description:
      'Clientes com contrato vencido e nenhum contrato ativo: convite para renovar.',
    filters: { ...noFilters(), contractExpired: true },
    emailSubject: '{{primeiro_nome}}, o seu contrato venceu',
    emailParagraphs: [
      'Olá, {{primeiro_nome}}!',
      'O contrato de {{produto_contratado}} venceu em {{vencimento_contrato}} e queremos manter você com a gente.',
      'Responda este e-mail e preparamos uma proposta de renovação sem burocracia.',
    ],
    whatsappText:
      'Olá, {primeiro_nome}! O contrato de {produto_contratado} venceu em {vencimento_contrato}. Quer que eu envie uma proposta de renovação?',
    whatsappDelayHours: 24,
    maxAttemptsPerLead: 3,
  },
  {
    id: 'at-risk',
    name: 'Ativos em risco',
    description: `Clientes ativos sem atividade há ${CRM_AT_RISK_DEFAULT_DAYS} dias ou com contrato vencido: um contato antes de virarem inativos.`,
    filters: {
      ...noFilters(),
      statuses: ['ACTIVE'],
      atRisk: true,
      noActivityDays: CRM_AT_RISK_DEFAULT_DAYS,
    },
    emailSubject:
      '{{primeiro_nome}}, está tudo certo com {{produto_contratado}}?',
    emailParagraphs: [
      'Olá, {{primeiro_nome}}!',
      'Passando para saber se está tudo certo com {{produto_contratado}} e se há algo em que possamos ajudar.',
      'Responda este e-mail com qualquer dúvida ou sugestão: ouvir você nos ajuda a melhorar.',
    ],
    whatsappText:
      'Olá, {primeiro_nome}! Passando para saber se está tudo certo com {produto_contratado}. Posso ajudar em algo?',
    whatsappDelayHours: 48,
    maxAttemptsPerLead: 2,
  },
]

export function findCustomerCampaignPreset(
  id: string,
): CustomerCampaignPreset | undefined {
  return CUSTOMER_CAMPAIGN_PRESETS.find((preset) => preset.id === id)
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The paragraphs as the simple HTML of a free-HTML e-mail template. */
export function presetEmailHtml(preset: CustomerCampaignPreset): string {
  const body = preset.emailParagraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px;font-size:16px;line-height:1.5">${escapeHtml(paragraph)}</p>`,
    )
    .join('')
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#1f2933;max-width:560px;margin:0 auto;padding:24px">${body}</div>`
}
