import { describe, expect, it } from 'vitest'
import { describeDelivery } from '../crm-campaign-delivery'

const at = new Date('2026-11-28T12:00:00Z')
const none = {
  sentAt: null,
  deliveredAt: null,
  clickedAt: null,
}

describe('describeDelivery', () => {
  it('returns null when the channel was not part of the campaign', () => {
    expect(describeDelivery('WHATSAPP', { ...none, status: 'NONE' })).toBeNull()
  })

  it('reports the most advanced WhatsApp step', () => {
    expect(
      describeDelivery('WHATSAPP', {
        ...none,
        status: 'SENT',
        sentAt: at,
        deliveredAt: at,
        readAt: at,
      }),
    ).toEqual({ channel: 'WHATSAPP', status: 'Lido', at: at.toISOString() })
    expect(
      describeDelivery('WHATSAPP', {
        ...none,
        status: 'SENT',
        sentAt: at,
        repliedAt: at,
      })?.status,
    ).toBe('Respondeu')
  })

  it('reports the most advanced e-mail step', () => {
    expect(
      describeDelivery('EMAIL', {
        ...none,
        status: 'SENT',
        sentAt: at,
        openedAt: at,
      })?.status,
    ).toBe('Aberto')
  })

  it('falls back to the delivery status without timestamps', () => {
    expect(describeDelivery('EMAIL', { ...none, status: 'FAILED' })).toEqual({
      channel: 'EMAIL',
      status: 'Falhou',
      at: null,
    })
    expect(
      describeDelivery('EMAIL', { ...none, status: 'PENDING' })?.status,
    ).toBe('Na fila')
  })
})
