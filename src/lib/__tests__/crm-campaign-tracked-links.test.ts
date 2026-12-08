import { describe, expect, it } from 'vitest'
import {
  campaignTrackedLinkUrl,
  createCampaignTrackedLinkToken,
  verifyCampaignTrackedLinkToken,
} from '../crm-campaign/tokens'
import { addCampaignLinkTracking } from '../crm-campaign/tracked-links'

const BASE = 'https://app.example.com/'
const URL_A = 'https://site.com/promo?a=1&b=2'

describe('tracked link token', () => {
  it('should round-trip the recipient for the signed destination', () => {
    const token = createCampaignTrackedLinkToken('rec_1', URL_A)
    expect(verifyCampaignTrackedLinkToken(token, URL_A)).toBe('rec_1')
  })

  it.each([
    ['another destination', 'https://evil.com'],
    ['a tampered destination', `${URL_A}&x=1`],
  ])('should reject %s', (_name, url) => {
    const token = createCampaignTrackedLinkToken('rec_1', URL_A)
    expect(verifyCampaignTrackedLinkToken(token, url)).toBeNull()
  })

  it('should reject another recipient with the same signature', () => {
    const signature = createCampaignTrackedLinkToken('rec_1', URL_A).split(
      '.',
    )[1]
    expect(
      verifyCampaignTrackedLinkToken(`rec_2.${signature}`, URL_A),
    ).toBeNull()
  })

  it.each(['rec_1', '', '.sig', 'rec_1.abc'])(
    'should reject malformed token %j',
    (token) => {
      expect(verifyCampaignTrackedLinkToken(token, URL_A)).toBeNull()
    },
  )
})

describe('addCampaignLinkTracking', () => {
  it('should rewrite web links to the audited redirect', () => {
    const html = `<a href="${URL_A.replace(/&/g, '&amp;')}">Oferta</a>`
    const out = addCampaignLinkTracking(html, 'rec_1', BASE)
    const expected = campaignTrackedLinkUrl(BASE, 'rec_1', URL_A).replace(
      /&/g,
      '&amp;',
    )
    expect(out).toBe(`<a href="${expected}">Oferta</a>`)
    expect(out).toContain('https://app.example.com/api/crm/campaigns/l/')
  })

  it('should keep single-quoted hrefs working', () => {
    const out = addCampaignLinkTracking(
      "<a class='x' href='https://site.com'>go</a>",
      'rec_1',
      BASE,
    )
    expect(out).toContain("href='https://app.example.com/api/crm/campaigns/l/")
  })

  it.each([
    '<a href="mailto:a@b.com">mail</a>',
    '<a href="tel:+5511999999999">tel</a>',
    '<a href="#topo">topo</a>',
    '<a href="https://app.example.com/api/crm/campaigns/c/tok">link</a>',
    '<a href="https://app.example.com/api/crm/unsubscribe/tok">sair</a>',
    '<img src="https://site.com/logo.png" />',
  ])('should leave %s untouched', (html) => {
    expect(addCampaignLinkTracking(html, 'rec_1', BASE)).toBe(html)
  })
})

describe('unsubscribe page', () => {
  it('should stay untouched in campaign e-mails', () => {
    const html = '<a href="https://app.example.com/unsubscribe/tok">sair</a>'
    expect(addCampaignLinkTracking(html, 'rec_1', BASE)).toBe(html)
  })
})
