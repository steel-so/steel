import { describe, expect, it } from 'vitest'
import {
  emailRecipientStatus,
  whatsappRecipientStatus,
} from '@/src/lib/crm-campaign/recipient-status'
import type { CrmCampaignRecipientDTO } from '@/types/crm-campaign'

const base: CrmCampaignRecipientDTO = {
  id: 'r1',
  name: 'Ana',
  email: 'ana@x.com',
  waId: '5511999999999',
  personId: null,
  leadId: null,
  emailStatus: 'NONE',
  emailSkipReason: null,
  emailError: null,
  emailSentAt: null,
  emailDeliveredAt: null,
  emailOpenedAt: null,
  emailClickedAt: null,
  emailBouncedAt: null,
  unsubscribedAt: null,
  whatsappStatus: 'NONE',
  whatsappSkipReason: null,
  whatsappError: null,
  whatsappSentAt: null,
  whatsappDeliveredAt: null,
  whatsappReadAt: null,
  whatsappClickedAt: null,
  whatsappRepliedAt: null,
  whatsappResendCount: 0,
  conversationId: null,
  convertedAt: null,
}

const at = '2026-10-09T13:00:00.000Z'

describe('recipient channel status', () => {
  it('should hide channels the recipient is not part of', () => {
    expect(emailRecipientStatus(base)).toBeNull()
    expect(whatsappRecipientStatus(base)).toBeNull()
  })

  it('should show the most advanced e-mail step', () => {
    const sent = { ...base, emailStatus: 'SENT' as const, emailSentAt: at }
    expect(emailRecipientStatus(sent)?.label).toBe('Enviado')
    const delivered = { ...sent, emailDeliveredAt: at }
    expect(emailRecipientStatus(delivered)?.label).toBe('Entregue')
    const opened = { ...delivered, emailOpenedAt: at }
    expect(emailRecipientStatus(opened)?.label).toBe('Abriu')
    const clicked = { ...opened, emailClickedAt: at }
    expect(emailRecipientStatus(clicked)?.label).toBe('Clicou')
  })

  it('should show a bounce over earlier delivery steps', () => {
    const row = {
      ...base,
      emailStatus: 'SENT' as const,
      emailSentAt: at,
      emailBouncedAt: at,
    }
    expect(emailRecipientStatus(row)).toMatchObject({
      key: 'bounced',
      tone: 'danger',
    })
  })

  it('should show WhatsApp read and reply', () => {
    const read = {
      ...base,
      whatsappStatus: 'SENT' as const,
      whatsappSentAt: at,
      whatsappDeliveredAt: at,
      whatsappReadAt: at,
    }
    expect(whatsappRecipientStatus(read)?.label).toBe('Leu')
    expect(
      whatsappRecipientStatus({ ...read, whatsappRepliedAt: at })?.label,
    ).toBe('Respondeu')
  })

  it('should explain skipped and failed sends', () => {
    expect(
      whatsappRecipientStatus({
        ...base,
        whatsappStatus: 'SKIPPED',
        whatsappSkipReason: 'opted_out',
      })?.label,
    ).toBe('Descadastrado (LGPD)')
    expect(
      emailRecipientStatus({
        ...base,
        emailStatus: 'FAILED',
        emailError: 'caixa cheia',
      })?.label,
    ).toBe('Falhou: caixa cheia')
  })

  it('should show queued sends', () => {
    expect(
      emailRecipientStatus({ ...base, emailStatus: 'PENDING' })?.label,
    ).toBe('Na fila')
  })
})
