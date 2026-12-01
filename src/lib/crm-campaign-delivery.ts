import type { CrmLeadCampaignDeliveryDTO } from '@/types/crm-lead-links'

type Stage = { at: Date | null; label: string }

type DeliveryRow = {
  status: string
  skipReason?: string | null
  sentAt: Date | null
  deliveredAt: Date | null
  readAt?: Date | null
  openedAt?: Date | null
  clickedAt: Date | null
  repliedAt?: Date | null
  bouncedAt?: Date | null
}

/**
 * Most advanced funnel step of one channel of a campaign recipient, in the
 * wording shown to the user ("Lido", "Respondeu", "Falhou"...). Returns null
 * when the channel was not part of the campaign for that contact.
 */
export function describeDelivery(
  channel: 'EMAIL' | 'WHATSAPP',
  row: DeliveryRow,
): CrmLeadCampaignDeliveryDTO | null {
  if (row.status === 'NONE') return null
  const base = { channel, at: null as string | null }

  const funnel: Stage[] =
    channel === 'WHATSAPP'
      ? [
          { at: row.repliedAt ?? null, label: 'Respondeu' },
          { at: row.clickedAt, label: 'Clicou' },
          { at: row.readAt ?? null, label: 'Lido' },
          { at: row.deliveredAt, label: 'Entregue' },
          { at: row.sentAt, label: 'Enviado' },
        ]
      : [
          { at: row.clickedAt, label: 'Clicou' },
          { at: row.openedAt ?? null, label: 'Aberto' },
          { at: row.bouncedAt ?? null, label: 'Retornou (bounce)' },
          { at: row.deliveredAt, label: 'Entregue' },
          { at: row.sentAt, label: 'Enviado' },
        ]

  const reached = funnel.find((s) => s.at !== null)
  if (reached?.at) {
    return { ...base, status: reached.label, at: reached.at.toISOString() }
  }
  const fallback: Record<string, string> = {
    PENDING: 'Na fila',
    SENDING: 'Enviando',
    SENT: 'Enviado',
    FAILED: 'Falhou',
    SKIPPED: 'Não enviado',
  }
  return { ...base, status: fallback[row.status] ?? row.status }
}
