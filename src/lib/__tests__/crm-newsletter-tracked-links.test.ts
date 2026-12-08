import { describe, expect, it } from 'vitest'
import { createCampaignTrackedLinkToken } from '../crm-campaign/tokens'
import {
  addNewsletterLinkTracking,
  createNewsletterTrackedLinkToken,
  isNewsletterTrackedUrl,
  newsletterTrackedLinkUrl,
  verifyNewsletterTrackedLinkToken,
} from '../crm-newsletter/tracked-links'
import { isTestLinkId, testLinkId } from '../tracked-link-token'

const BASE = 'https://app.example.com'
const URL_A = 'https://site.com/post?a=1&b=2'

describe('newsletter tracked link token', () => {
  it('should round-trip the recipient', () => {
    const token = createNewsletterTrackedLinkToken('rec_1', URL_A)
    expect(verifyNewsletterTrackedLinkToken(token, URL_A)).toBe('rec_1')
  })

  it('should reject another destination', () => {
    const token = createNewsletterTrackedLinkToken('rec_1', URL_A)
    expect(
      verifyNewsletterTrackedLinkToken(token, 'https://evil.com'),
    ).toBeNull()
  })

  it('should not accept a campaign token (domain separation)', () => {
    const token = createCampaignTrackedLinkToken('rec_1', URL_A)
    expect(verifyNewsletterTrackedLinkToken(token, URL_A)).toBeNull()
  })

  it('should mark test-send ids', () => {
    expect(isTestLinkId(testLinkId('u1'))).toBe(true)
    expect(isTestLinkId('cuid123')).toBe(false)
  })
})

describe('addNewsletterLinkTracking', () => {
  it('should rewrite content links to the newsletter redirect', () => {
    const out = addNewsletterLinkTracking(
      `<a href="${URL_A.replace(/&/g, '&amp;')}">Ler</a>`,
      'rec_1',
      BASE,
    )
    expect(out).toContain(`${BASE}/api/newsletters/l/rec_1.`)
    expect(out).toContain('?u=')
  })

  it.each([
    `<a href="${BASE}/newsletter/sair/tok">sair</a>`,
    `<a href="${BASE}/newsletter/preferencias/tok">prefs</a>`,
    `<a href="${BASE}/api/newsletters/poll/tok">votar</a>`,
    '<a href="mailto:a@b.com">mail</a>',
  ])('should leave %s untouched', (html) => {
    expect(addNewsletterLinkTracking(html, 'rec_1', BASE)).toBe(html)
  })

  it('should recognise its own redirect URLs', () => {
    expect(
      isNewsletterTrackedUrl(newsletterTrackedLinkUrl(BASE, 'r', URL_A), BASE),
    ).toBe(true)
    expect(isNewsletterTrackedUrl(URL_A, BASE)).toBe(false)
  })
})
