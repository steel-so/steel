import type {
  CrmCampaignDeliveryStatusDTO,
  CrmCampaignRecipientDTO,
} from '@/types/crm-campaign'

export type RecipientChannelTone =
  | 'neutral'
  | 'info'
  | 'success'
  | 'warning'
  | 'danger'

export interface RecipientChannelStatus {
  key: string
  label: string
  tone: RecipientChannelTone
}

const SKIP_REASON_LABEL: Record<string, string> = {
  opted_out: 'Descadastrado (LGPD)',
  blocked: 'Na lista de bloqueio',
  missing: 'Sem contato no canal',
  canceled: 'Campanha cancelada',
}

interface ChannelTimestamps {
  sent: string | null
  delivered: string | null
  seen: string | null
  clicked: string | null
  replied: string | null
  bounced?: string | null
  unsubscribed?: string | null
}

/**
 * The stored `*Status` only tracks the send lifecycle (queued -> sent /
 * failed / skipped). Delivery, read, click and reply arrive later as
 * timestamps from webhooks and tracking links, so the status a person should
 * see is the most advanced step reached, derived from both.
 */
function derive(
  status: CrmCampaignDeliveryStatusDTO,
  skipReason: string | null,
  error: string | null,
  at: ChannelTimestamps,
  seenLabel: string,
): RecipientChannelStatus | null {
  if (status === 'NONE') return null
  if (status === 'SKIPPED') {
    return {
      key: 'skipped',
      label: skipReason
        ? (SKIP_REASON_LABEL[skipReason] ?? skipReason)
        : 'Não enviado',
      tone: 'neutral',
    }
  }
  if (at.bounced) {
    return { key: 'bounced', label: 'Voltou (bounce)', tone: 'danger' }
  }
  if (at.unsubscribed) {
    return { key: 'unsubscribed', label: 'Descadastrou', tone: 'warning' }
  }
  if (status === 'FAILED' && !at.delivered && !at.seen) {
    return {
      key: 'failed',
      label: error ? `Falhou: ${error}` : 'Falhou',
      tone: 'danger',
    }
  }
  if (at.replied) return { key: 'replied', label: 'Respondeu', tone: 'success' }
  if (at.clicked) return { key: 'clicked', label: 'Clicou', tone: 'success' }
  if (at.seen) return { key: 'seen', label: seenLabel, tone: 'success' }
  if (at.delivered) return { key: 'delivered', label: 'Entregue', tone: 'info' }
  if (status === 'SENT' || at.sent) {
    return { key: 'sent', label: 'Enviado', tone: 'info' }
  }
  if (status === 'SENDING') {
    return { key: 'sending', label: 'Enviando', tone: 'info' }
  }
  return { key: 'pending', label: 'Na fila', tone: 'neutral' }
}

export function emailRecipientStatus(
  row: CrmCampaignRecipientDTO,
): RecipientChannelStatus | null {
  return derive(
    row.emailStatus,
    row.emailSkipReason,
    row.emailError,
    {
      sent: row.emailSentAt,
      delivered: row.emailDeliveredAt,
      seen: row.emailOpenedAt,
      clicked: row.emailClickedAt,
      replied: null,
      bounced: row.emailBouncedAt,
      unsubscribed: row.unsubscribedAt,
    },
    'Abriu',
  )
}

export function whatsappRecipientStatus(
  row: CrmCampaignRecipientDTO,
): RecipientChannelStatus | null {
  return derive(
    row.whatsappStatus,
    row.whatsappSkipReason,
    row.whatsappError,
    {
      sent: row.whatsappSentAt,
      delivered: row.whatsappDeliveredAt,
      seen: row.whatsappReadAt,
      clicked: row.whatsappClickedAt,
      replied: row.whatsappRepliedAt,
    },
    'Leu',
  )
}
