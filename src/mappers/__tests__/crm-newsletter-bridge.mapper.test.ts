import { describe, expect, it } from 'vitest'
import { toCrmPersonNewsletterSubscriptionDTO } from '../crm-newsletter-bridge.mapper'

const date = new Date('2026-01-02T03:04:05.000Z')
const iso = date.toISOString()

const row = (over: Record<string, unknown> = {}) =>
  ({
    id: 'sub1',
    newsletterId: 'n1',
    newsletter: { name: 'News', status: 'ACTIVE' },
    email: 'a@b.c',
    status: 'ACTIVE',
    source: 'FORM',
    consentAt: date,
    confirmedAt: null,
    unsubscribedAt: null,
    lastOpenedAt: date,
    lastClickedAt: null,
    ...over,
  }) as never

describe('toCrmPersonNewsletterSubscriptionDTO', () => {
  it('maps dates, null dates and flags', () => {
    const dto = toCrmPersonNewsletterSubscriptionDTO(row())
    expect(dto).toMatchObject({
      subscriberId: 'sub1',
      newsletterName: 'News',
      newsletterArchived: false,
      consentAt: iso,
      confirmedAt: null,
      lastOpenedAt: iso,
      lastClickedAt: null,
      canUnsubscribe: true,
      welcome: null,
    })
  })

  it('marks archived newsletters and unsubscribed rows', () => {
    const dto = toCrmPersonNewsletterSubscriptionDTO(
      row({
        newsletter: { name: 'N', status: 'ARCHIVED' },
        status: 'UNSUBSCRIBED',
        unsubscribedAt: date,
      }),
    )
    expect(dto.newsletterArchived).toBe(true)
    expect(dto.canUnsubscribe).toBe(false)
    expect(dto.unsubscribedAt).toBe(iso)
  })

  it('lets pending subscribers unsubscribe', () => {
    expect(
      toCrmPersonNewsletterSubscriptionDTO(row({ status: 'PENDING' }))
        .canUnsubscribe,
    ).toBe(true)
  })

  it('includes welcome stats only when something was sent', () => {
    const stats = { sent: 2, opened: 1 } as never
    expect(toCrmPersonNewsletterSubscriptionDTO(row(), stats).welcome).toBe(
      stats,
    )
    expect(
      toCrmPersonNewsletterSubscriptionDTO(row(), { sent: 0 } as never).welcome,
    ).toBeNull()
  })
})
