import { describe, expect, it } from 'vitest'
import {
  channelDelayMs,
  firstBlockingRule,
} from '@/src/lib/crm-campaign/send-rules'

const HOUR = 3_600_000
const both = {
  emailEnabled: true,
  whatsappEnabled: true,
  firstChannel: 'EMAIL' as const,
  whatsappDelayHours: 24,
}
const clean = {
  contactBlocked: false,
  activeNegotiation: false,
  attempts: 0,
  replied: false,
}

describe('channelDelayMs', () => {
  it('delays the second channel only', () => {
    expect(channelDelayMs(both, 'EMAIL')).toBe(0)
    expect(channelDelayMs(both, 'WHATSAPP')).toBe(24 * HOUR)
  })

  it('lets WhatsApp go first and delays the e-mail', () => {
    const flipped = { ...both, firstChannel: 'WHATSAPP' as const }
    expect(channelDelayMs(flipped, 'WHATSAPP')).toBe(0)
    expect(channelDelayMs(flipped, 'EMAIL')).toBe(24 * HOUR)
  })

  it('does not delay a lone channel', () => {
    expect(channelDelayMs({ ...both, emailEnabled: false }, 'WHATSAPP')).toBe(0)
  })
})

describe('firstBlockingRule', () => {
  const campaign = { maxAttemptsPerLead: 2, stopOnReply: true }

  it('allows a clean contact', () => {
    expect(firstBlockingRule(campaign, clean)).toBeNull()
  })

  it('blocks blocked contacts first', () => {
    expect(
      firstBlockingRule(campaign, {
        ...clean,
        contactBlocked: true,
        replied: true,
      }),
    ).toBe('contact_blocked')
  })

  it('stops on reply only when enabled', () => {
    expect(firstBlockingRule(campaign, { ...clean, replied: true })).toBe(
      'replied',
    )
    expect(
      firstBlockingRule(
        { ...campaign, stopOnReply: false },
        { ...clean, replied: true },
      ),
    ).toBeNull()
  })

  it('blocks an active negotiation', () => {
    expect(
      firstBlockingRule(campaign, { ...clean, activeNegotiation: true }),
    ).toBe('active_negotiation')
  })

  it('caps attempts, and null means unlimited', () => {
    expect(firstBlockingRule(campaign, { ...clean, attempts: 2 })).toBe(
      'max_attempts',
    )
    expect(firstBlockingRule(campaign, { ...clean, attempts: 1 })).toBeNull()
    expect(
      firstBlockingRule(
        { ...campaign, maxAttemptsPerLead: null },
        { ...clean, attempts: 99 },
      ),
    ).toBeNull()
  })
})
