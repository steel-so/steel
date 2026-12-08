import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BETTER_AUTH_URL } from '@/lib/env/server'
import { createFakeNewsletterRecipient } from '@/src/__tests__/factories/newsletter-nl-issues.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import {
  createNewsletterTrackedLinkToken,
  newsletterTrackedLinkUrl,
} from '@/src/lib/crm-newsletter/tracked-links'
import { err, ok } from '@/src/lib/result'
import { testLinkId } from '@/src/lib/tracked-link-token'

vi.mock('@/src/repositories/crm-newsletter-delivery.repository')
vi.mock('@/src/services/crm-newsletter-bridge.service')
vi.mock('@/src/lib/crm-lead-automation-link')

import { triggerLearnMoreClick } from '@/src/lib/crm-lead-automation-link'
import { CrmNewsletterDeliveryRepository } from '@/src/repositories/crm-newsletter-delivery.repository'
import type { ResendWebhookEvent } from '@/src/schemas/crm-campaign.schema'
import { CrmNewsletterBridge } from '../crm-newsletter-bridge.service'
import { CrmNewsletterTrackingService as Service } from '../crm-newsletter-tracking.service'

const repo = vi.mocked(CrmNewsletterDeliveryRepository)
const bridge = vi.mocked(CrmNewsletterBridge)
const NOW = new Date('2026-10-28T13:00:00.000Z')
const EARLIER = '2026-10-28T12:59:00.000Z'

const recipient = {
  ...createFakeNewsletterRecipient({ id: 'r1', subscriberId: 's1' }),
  issue: { id: 'is1', workspaceId: 'ws1', newsletterId: 'nl1' },
}

function event(
  type: string,
  data: Record<string, unknown> = {},
  createdAt: string | undefined = EARLIER,
): ResendWebhookEvent {
  return {
    type,
    created_at: createdAt,
    data: { email_id: 'msg-1', ...data },
  }
}

describe('CrmNewsletterTrackingService.onEmailEvent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    repo.findByProviderMessageId.mockResolvedValue(ok(recipient))
    repo.markFirst.mockResolvedValue(ok(true))
    repo.touchSubscriber.mockResolvedValue(ok(undefined))
    repo.recordClick.mockResolvedValue(ok(undefined))
    repo.bounceEverywhere.mockResolvedValue(ok(2))
    repo.complain.mockResolvedValue(ok(undefined))
  })

  it('returns false for messages that are not newsletter e-mails', async () => {
    repo.findByProviderMessageId.mockResolvedValueOnce(ok(null))
    expect(
      expectOk(await Service.onEmailEvent(event('email.opened'), NOW)),
    ).toBe(false)
    repo.findByProviderMessageId.mockResolvedValueOnce(err(databaseError()))
    expectErr(await Service.onEmailEvent(event('email.opened'), NOW))
  })

  it('marks delivery with the event time', async () => {
    expect(
      expectOk(await Service.onEmailEvent(event('email.delivered'), NOW)),
    ).toBe(true)
    expect(repo.markFirst).toHaveBeenCalledWith(
      'r1',
      'deliveredAt',
      new Date(EARLIER),
    )
  })

  it('falls back to now for missing, invalid or future timestamps', async () => {
    await Service.onEmailEvent(
      { type: 'email.delivered', data: { email_id: 'msg-1' } },
      NOW,
    )
    await Service.onEmailEvent(event('email.delivered', {}, 'nope'), NOW)
    await Service.onEmailEvent(
      event('email.delivered', {}, '2030-01-01T00:00:00Z'),
      NOW,
    )
    for (const call of repo.markFirst.mock.calls) expect(call[2]).toEqual(NOW)
  })

  it('marks opens and touches the subscriber', async () => {
    expectOk(await Service.onEmailEvent(event('email.opened'), NOW))
    expect(repo.touchSubscriber).toHaveBeenCalledWith(
      's1',
      'lastOpenedAt',
      new Date(EARLIER),
    )
  })

  it('marks clicks (and the open), stores the URL and touches the subscriber', async () => {
    expectOk(
      await Service.onEmailEvent(
        event('email.clicked', { click: { link: 'https://acme.com/x' } }),
        NOW,
      ),
    )
    expect(repo.markFirst.mock.calls.map((call) => call[1])).toEqual([
      'openedAt',
      'clickedAt',
    ])
    expect(repo.recordClick).toHaveBeenCalledWith({
      issueId: 'is1',
      recipientId: 'r1',
      url: 'https://acme.com/x',
      clickedAt: new Date(EARLIER),
    })
    expect(repo.touchSubscriber).toHaveBeenCalledWith(
      's1',
      'lastClickedAt',
      new Date(EARLIER),
    )

    vi.clearAllMocks()
    expectOk(await Service.onEmailEvent(event('email.clicked'), NOW))
    expect(repo.recordClick).not.toHaveBeenCalled()
  })

  it('disables the address everywhere only on permanent bounces', async () => {
    expectOk(
      await Service.onEmailEvent(
        event('email.bounced', { bounce: { type: 'Permanent' } }),
        NOW,
      ),
    )
    expect(repo.bounceEverywhere).toHaveBeenCalledWith(
      'ws1',
      recipient.email,
      new Date(EARLIER),
    )
    vi.clearAllMocks()
    expectOk(
      await Service.onEmailEvent(
        event('email.bounced', { bounce: { type: 'Transient' } }),
        NOW,
      ),
    )
    expect(repo.markFirst).toHaveBeenCalledWith(
      'r1',
      'bouncedAt',
      new Date(EARLIER),
    )
    expect(repo.bounceEverywhere).not.toHaveBeenCalled()
  })

  it('takes complaints out of that newsletter', async () => {
    expectOk(await Service.onEmailEvent(event('email.complained'), NOW))
    expect(repo.complain).toHaveBeenCalledWith('s1', new Date(EARLIER))
  })

  describe('CRM bridge (ADR 0054 phase 2)', () => {
    it('emits received and opened only on the first mark', async () => {
      await Service.onEmailEvent(event('email.delivered'), NOW)
      await Service.onEmailEvent(event('email.opened'), NOW)
      expect(bridge.emit.mock.calls.map((c) => c[0])).toEqual([
        { type: 'issue_received', subscriberId: 's1', issueId: 'is1' },
        { type: 'issue_opened', subscriberId: 's1', issueId: 'is1' },
      ])

      bridge.emit.mockClear()
      repo.markFirst.mockResolvedValue(ok(false))
      await Service.onEmailEvent(event('email.delivered'), NOW)
      await Service.onEmailEvent(event('email.opened'), NOW)
      expect(bridge.emit).not.toHaveBeenCalled()
    })

    it('emits the implied open once and every click with its URL', async () => {
      await Service.onEmailEvent(
        event('email.clicked', { click: { link: 'https://acme.com/x' } }),
        NOW,
      )
      expect(bridge.emit.mock.calls.map((c) => c[0])).toEqual([
        { type: 'issue_opened', subscriberId: 's1', issueId: 'is1' },
        {
          type: 'link_clicked',
          subscriberId: 's1',
          issueId: 'is1',
          recipientId: 'r1',
          url: 'https://acme.com/x',
        },
      ])

      bridge.emit.mockClear()
      repo.markFirst.mockResolvedValue(ok(false))
      await Service.onEmailEvent(event('email.clicked'), NOW)
      expect(bridge.emit.mock.calls.map((c) => c[0])).toEqual([
        {
          type: 'link_clicked',
          subscriberId: 's1',
          issueId: 'is1',
          recipientId: 'r1',
          url: null,
        },
      ])
    })
  })

  it('ignores other event types but claims the message', async () => {
    expect(expectOk(await Service.onEmailEvent(event('email.sent'), NOW))).toBe(
      true,
    )
    expect(repo.markFirst).not.toHaveBeenCalled()
  })

  it('propagates every write failure', async () => {
    const fail = err(databaseError())
    const cases: Array<[string, Record<string, unknown>, () => void]> = [
      ['email.delivered', {}, () => repo.markFirst.mockResolvedValueOnce(fail)],
      ['email.opened', {}, () => repo.markFirst.mockResolvedValueOnce(fail)],
      [
        'email.opened',
        {},
        () => repo.touchSubscriber.mockResolvedValueOnce(fail),
      ],
      ['email.clicked', {}, () => repo.markFirst.mockResolvedValueOnce(fail)],
      [
        'email.clicked',
        {},
        () =>
          repo.markFirst
            .mockResolvedValueOnce(ok(true))
            .mockResolvedValueOnce(fail),
      ],
      [
        'email.clicked',
        { click: { link: 'https://a' } },
        () => repo.recordClick.mockResolvedValueOnce(fail),
      ],
      [
        'email.clicked',
        {},
        () => repo.touchSubscriber.mockResolvedValueOnce(fail),
      ],
      ['email.bounced', {}, () => repo.markFirst.mockResolvedValueOnce(fail)],
      [
        'email.bounced',
        {},
        () => repo.bounceEverywhere.mockResolvedValueOnce(fail),
      ],
      [
        'email.complained',
        {},
        () => repo.markFirst.mockResolvedValueOnce(fail),
      ],
      ['email.complained', {}, () => repo.complain.mockResolvedValueOnce(fail)],
    ]
    for (const [type, data, arrange] of cases) {
      arrange()
      expectErr(await Service.onEmailEvent(event(type, data), NOW))
    }
  })
})

describe('CrmNewsletterTrackingService learn-more click', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    repo.findByProviderMessageId.mockResolvedValue(
      ok({ ...recipient, email: 'ana@exemplo.com' }),
    )
    repo.markFirst.mockResolvedValue(ok(true))
    repo.touchSubscriber.mockResolvedValue(ok(undefined))
    repo.recordClick.mockResolvedValue(ok(undefined))
  })

  it('should fire on a click, resolving the lead by the recipient e-mail', async () => {
    await Service.onEmailEvent(event('email.clicked'), NOW)
    expect(triggerLearnMoreClick).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      source: 'newsletter_click',
      refId: 'r1',
      emails: ['ana@exemplo.com'],
    })
  })

  it.each([
    'email.delivered',
    'email.opened',
    'email.bounced',
    'email.complained',
  ])('should not fire on %s', async (type) => {
    await Service.onEmailEvent(event(type), NOW)
    expect(triggerLearnMoreClick).not.toHaveBeenCalled()
  })

  it('should not fire for a message that is not a newsletter e-mail', async () => {
    repo.findByProviderMessageId.mockResolvedValueOnce(ok(null))
    await Service.onEmailEvent(event('email.clicked'), NOW)
    expect(triggerLearnMoreClick).not.toHaveBeenCalled()
  })
})

describe('CrmNewsletterTrackingService.resolveLinkClick', () => {
  const URL_A = 'https://site.com/post'
  const origin = { ipAddress: '1.2.3.4', userAgent: 'UA' }

  beforeEach(() => {
    vi.clearAllMocks()
    repo.findById.mockResolvedValue(ok(recipient))
    repo.recordClick.mockResolvedValue(ok(undefined))
    repo.markFirst.mockResolvedValue(ok(true))
    repo.touchSubscriber.mockResolvedValue(ok(undefined))
  })

  it('audits the click, marks the funnel and fires the bridge', async () => {
    const token = createNewsletterTrackedLinkToken('r1', URL_A)
    const url = expectOk(
      await Service.resolveLinkClick(token, URL_A, NOW, origin),
    )
    expect(url).toBe(URL_A)
    expect(repo.recordClick).toHaveBeenCalledWith({
      issueId: recipient.issueId,
      recipientId: 'r1',
      url: URL_A,
      clickedAt: NOW,
      ...origin,
    })
    expect(repo.markFirst).toHaveBeenCalledWith('r1', 'clickedAt', NOW)
    expect(bridge.emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'link_clicked', url: URL_A }),
    )
    expect(triggerLearnMoreClick).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      source: 'newsletter_click',
      refId: 'r1',
      emails: [recipient.email],
    })
  })

  it('rejects a tampered destination', async () => {
    const token = createNewsletterTrackedLinkToken('r1', URL_A)
    expectErr(
      await Service.resolveLinkClick(token, 'https://evil.com', NOW, origin),
    )
    expect(repo.recordClick).not.toHaveBeenCalled()
  })

  it('rejects a signed non-web destination', async () => {
    const bad = 'javascript:alert(1)'
    const token = createNewsletterTrackedLinkToken('r1', bad)
    expectErr(await Service.resolveLinkClick(token, bad, NOW, origin))
    expect(repo.recordClick).not.toHaveBeenCalled()
  })

  it('only redirects (no audit row) on test-send links', async () => {
    const token = createNewsletterTrackedLinkToken(testLinkId('u1'), URL_A)
    expect(
      expectOk(await Service.resolveLinkClick(token, URL_A, NOW, origin)),
    ).toBe(URL_A)
    expect(repo.findById).not.toHaveBeenCalled()
    expect(repo.recordClick).not.toHaveBeenCalled()
  })

  it('skips the webhook click already audited by our redirect', async () => {
    repo.findByProviderMessageId.mockResolvedValue(ok(recipient))
    const tracked = newsletterTrackedLinkUrl(BETTER_AUTH_URL, 'r1', URL_A)
    await Service.onEmailEvent(
      event('email.clicked', { click: { link: tracked } }),
      NOW,
    )
    expect(repo.recordClick).not.toHaveBeenCalled()
    expect(bridge.emit).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'link_clicked' }),
    )
    expect(triggerLearnMoreClick).not.toHaveBeenCalled()
  })
})
