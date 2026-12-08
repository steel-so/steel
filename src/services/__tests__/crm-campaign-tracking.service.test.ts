import type { CrmCampaign } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCampaignSite } from '@/src/__tests__/factories/campaign-site.factory'
import {
  createFakeCrmCampaign,
  createFakeCrmCampaignRecipient,
} from '@/src/__tests__/factories/crm-campaign.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import {
  createCampaignLinkToken,
  createCampaignTrackedLinkToken,
} from '@/src/lib/crm-campaign/tokens'
import { err, ok } from '@/src/lib/result'
import { testLinkId } from '@/src/lib/tracked-link-token'

vi.mock('@/src/repositories/crm-campaign.repository')
vi.mock('@/src/repositories/crm-campaign-lookup.repository')
vi.mock('@/src/repositories/crm-activity.repository')
vi.mock('@/src/lib/crm-lead-automation-link')
vi.mock('@/src/lib/crm-workflow/emit-hooks')

import { triggerLearnMoreClick } from '@/src/lib/crm-lead-automation-link'
import { emitCampaignRecipientTrigger } from '@/src/lib/crm-workflow/emit-hooks'
import { CrmActivityRepository } from '@/src/repositories/crm-activity.repository'
import {
  CrmCampaignConversionRepository,
  CrmCampaignLinkClickRepository,
  CrmCampaignRecipientRepository,
  CrmCampaignRepository,
} from '@/src/repositories/crm-campaign.repository'
import { CrmCampaignLookupRepository } from '@/src/repositories/crm-campaign-lookup.repository'
import {
  CrmCampaignTrackingService,
  convertsRecipient,
  matchesDestination,
} from '../crm-campaign-tracking.service'

const campaigns = vi.mocked(CrmCampaignRepository)
const recipients = vi.mocked(CrmCampaignRecipientRepository)
const conversions = vi.mocked(CrmCampaignConversionRepository)
const lookup = vi.mocked(CrmCampaignLookupRepository)
const linkClicks = vi.mocked(CrmCampaignLinkClickRepository)

const NOW = new Date('2026-10-09T13:00:00.000Z')
const T = CrmCampaignTrackingService

function campaign(overrides?: Partial<CrmCampaign>) {
  return createFakeCrmCampaign({
    id: 'c1',
    workspaceId: 'ws1',
    slug: 'bf',
    destinationType: 'FORM',
    formId: 'f1',
    ...overrides,
  })
}

function withRecipient(c: CrmCampaign = campaign()) {
  recipients.findWithCampaign.mockResolvedValue(
    ok({
      ...createFakeCrmCampaignRecipient({ id: 'r1', campaignId: c.id }),
      campaign: c,
    }),
  )
}

beforeEach(() => {
  recipients.markFirst.mockResolvedValue(ok(true))
  lookup.findForm.mockResolvedValue(
    ok({ id: 'f1', token: 'ftok', published: true }),
  )
  conversions.record.mockResolvedValue(ok({ id: 'cv1' } as never))
})

describe('recordOpen()', () => {
  it('should mark the first open of an e-mail token', async () => {
    expect(
      expectOk(await T.recordOpen(createCampaignLinkToken('r1', 'EMAIL'), NOW)),
    ).toBe(true)
    expect(recipients.markFirst).toHaveBeenCalledWith(
      { id: 'r1' },
      'emailOpenedAt',
      NOW,
    )
  })

  it('should ignore invalid and WhatsApp tokens', async () => {
    expect(expectOk(await T.recordOpen('bad', NOW))).toBe(false)
    expect(
      expectOk(
        await T.recordOpen(createCampaignLinkToken('r1', 'WHATSAPP'), NOW),
      ),
    ).toBe(false)
  })
})

describe('resolveClick()', () => {
  it('should mark e-mail click + open and redirect with UTMs and ref', async () => {
    withRecipient()
    const token = createCampaignLinkToken('r1', 'EMAIL')
    const url = new URL(expectOk(await T.resolveClick(token, NOW)))
    expect(url.pathname).toBe('/f/ftok')
    expect(url.searchParams.get('utm_source')).toBe('email')
    expect(url.searchParams.get('utm_campaign')).toBe('bf')
    expect(url.searchParams.get('stc')).toBe(token)
    expect(recipients.markFirst).toHaveBeenCalledWith(
      { id: 'r1' },
      'emailClickedAt',
      NOW,
    )
    expect(recipients.markFirst).toHaveBeenCalledWith(
      { id: 'r1' },
      'emailOpenedAt',
      NOW,
    )
  })

  it('should mark WhatsApp clicks and reach the form', async () => {
    withRecipient()
    const url = expectOk(
      await T.resolveClick(createCampaignLinkToken('r1', 'WHATSAPP'), NOW),
    )
    expect(url).toContain('/f/ftok?utm_source=whatsapp')
    expect(recipients.markFirst).toHaveBeenCalledWith(
      { id: 'r1' },
      'whatsappClickedAt',
      NOW,
    )
  })

  it('should reject invalid tokens and gone campaigns/destinations', async () => {
    expectErr(await T.resolveClick('bad', NOW), 'CRM_CAMPAIGN_LINK_INVALID')
    const token = createCampaignLinkToken('r1', 'EMAIL')

    recipients.findWithCampaign.mockResolvedValueOnce(ok(null))
    expectErr(await T.resolveClick(token, NOW), 'CRM_CAMPAIGN_LINK_INVALID')

    withRecipient(campaign({ deletedAt: NOW }))
    expectErr(await T.resolveClick(token, NOW), 'CRM_CAMPAIGN_LINK_INVALID')

    withRecipient(campaign({ destinationType: null, formId: null }))
    expectErr(await T.resolveClick(token, NOW), 'CRM_CAMPAIGN_LINK_INVALID')

    withRecipient()
    lookup.findForm.mockResolvedValueOnce(ok(null))
    expectErr(await T.resolveClick(token, NOW), 'CRM_CAMPAIGN_LINK_INVALID')
    lookup.findForm.mockResolvedValueOnce(err(databaseError('x')))
    expectErr(await T.resolveClick(token, NOW), 'DATABASE_ERROR')
    recipients.findWithCampaign.mockResolvedValueOnce(err(databaseError('x')))
    expectErr(await T.resolveClick(token, NOW), 'DATABASE_ERROR')
  })
})

describe('resolveClick() lead automation', () => {
  function recipientWith(overrides: Record<string, unknown>) {
    recipients.findWithCampaign.mockResolvedValue(
      ok({
        ...createFakeCrmCampaignRecipient({
          id: 'r1',
          campaignId: 'c1',
          ...overrides,
        }),
        campaign: campaign(),
      }),
    )
  }
  const email = () => createCampaignLinkToken('r1', 'EMAIL')

  it('should fire a learn-more click with the recipient contacts', async () => {
    recipientWith({
      leadId: 'lead1',
      email: 'ana@exemplo.com',
      waId: '5511999990000',
      emailSentAt: new Date(NOW.getTime() - 60_000),
    })
    expectOk(await T.resolveClick(email(), NOW))
    expect(triggerLearnMoreClick).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      source: 'campaign_click',
      refId: 'r1',
      leadId: 'lead1',
      emails: ['ana@exemplo.com'],
      phones: ['5511999990000'],
    })
  })

  it('should fire for a WhatsApp click', async () => {
    recipientWith({
      leadId: 'lead1',
      whatsappSentAt: new Date(NOW.getTime() - 60_000),
    })
    expectOk(
      await T.resolveClick(createCampaignLinkToken('r1', 'WHATSAPP'), NOW),
    )
    expect(triggerLearnMoreClick).toHaveBeenCalledTimes(1)
  })

  it('should ignore a click right after the send (security scanner)', async () => {
    recipientWith({
      leadId: 'lead1',
      emailSentAt: new Date(NOW.getTime() - 2_000),
    })
    expectOk(await T.resolveClick(email(), NOW))
    expect(triggerLearnMoreClick).not.toHaveBeenCalled()
  })

  it('should not fire for an invalid token or a gone campaign', async () => {
    expectErr(await T.resolveClick('bad', NOW), 'CRM_CAMPAIGN_LINK_INVALID')
    recipients.findWithCampaign.mockResolvedValueOnce(ok(null))
    expectErr(await T.resolveClick(email(), NOW), 'CRM_CAMPAIGN_LINK_INVALID')
    expect(triggerLearnMoreClick).not.toHaveBeenCalled()
  })

  it('should not fire for the open pixel', async () => {
    expectOk(await T.recordOpen(email(), NOW))
    expect(triggerLearnMoreClick).not.toHaveBeenCalled()
  })
})

describe('attribute()', () => {
  const base = {
    workspaceId: 'ws1',
    kind: 'FORM_SUBMISSION' as const,
    sourceRef: 'sub1',
    formId: 'f1',
    leadId: 'lead1',
  }

  it('should attribute a submission to the recipient of the token', async () => {
    withRecipient()
    const ref = createCampaignLinkToken('r1', 'WHATSAPP')
    expect(
      expectOk(
        await T.attribute({ ...base, ref: { ref, utmSource: 'email' } }, NOW),
      ),
    ).toBe(true)
    expect(conversions.record).toHaveBeenCalledWith({
      campaignId: 'c1',
      recipientId: 'r1',
      channel: 'WHATSAPP',
      kind: 'FORM_SUBMISSION',
      sourceRef: 'sub1',
      leadId: 'lead1',
      personId: null,
      siteId: null,
      sitePageId: null,
      formId: 'f1',
    })
    expect(recipients.markFirst).toHaveBeenCalledWith(
      { id: 'r1' },
      'convertedAt',
      NOW,
    )
  })

  it('should fall back to the utm_campaign slug (forwarded link)', async () => {
    campaigns.findBySlug.mockResolvedValue(ok(campaign()))
    expect(
      expectOk(
        await T.attribute(
          { ...base, ref: { utmCampaign: 'bf', utmSource: 'whatsapp' } },
          NOW,
        ),
      ),
    ).toBe(true)
    expect(conversions.record).toHaveBeenCalledWith(
      expect.objectContaining({ recipientId: null, channel: 'WHATSAPP' }),
    )
    expect(recipients.markFirst).not.toHaveBeenCalled()

    // Unknown token recipient → slug.
    recipients.findWithCampaign.mockResolvedValueOnce(ok(null))
    expectOk(
      await T.attribute(
        {
          ...base,
          ref: {
            ref: createCampaignLinkToken('gone', 'EMAIL'),
            utmCampaign: 'bf',
            utmSource: 'x',
          },
        },
        NOW,
      ),
    )
    expect(conversions.record).toHaveBeenLastCalledWith(
      expect.objectContaining({ channel: null }),
    )
  })

  it('should ignore other destinations, workspaces and duplicates', async () => {
    campaigns.findBySlug.mockResolvedValue(ok(campaign()))
    expect(
      expectOk(
        await T.attribute(
          { ...base, formId: 'f2', ref: { utmCampaign: 'bf' } },
          NOW,
        ),
      ),
    ).toBe(false)
    expect(
      expectOk(
        await T.attribute(
          {
            ...base,
            kind: 'LANDING_VIEW',
            ref: { utmCampaign: 'bf' },
          },
          NOW,
        ),
      ),
    ).toBe(false)
    expect(
      expectOk(
        await T.attribute(
          { ...base, workspaceId: 'other', ref: { utmCampaign: 'bf' } },
          NOW,
        ),
      ),
    ).toBe(false)
    expect(expectOk(await T.attribute({ ...base, ref: {} }, NOW))).toBe(false)

    campaigns.findBySlug.mockResolvedValueOnce(ok(null))
    expect(
      expectOk(await T.attribute({ ...base, ref: { utmCampaign: 'zz' } }, NOW)),
    ).toBe(false)

    conversions.record.mockResolvedValueOnce(ok(null))
    withRecipient()
    expect(
      expectOk(
        await T.attribute(
          { ...base, ref: { ref: createCampaignLinkToken('r1', 'EMAIL') } },
          NOW,
        ),
      ),
    ).toBe(false)
    expect(recipients.markFirst).not.toHaveBeenCalled()
  })

  it('should propagate failures', async () => {
    const ref = { ref: createCampaignLinkToken('r1', 'EMAIL') }
    recipients.findWithCampaign.mockResolvedValueOnce(err(databaseError('x')))
    expectErr(await T.attribute({ ...base, ref }, NOW), 'DATABASE_ERROR')
    campaigns.findBySlug.mockResolvedValueOnce(err(databaseError('x')))
    expectErr(
      await T.attribute({ ...base, ref: { utmCampaign: 'bf' } }, NOW),
      'DATABASE_ERROR',
    )
    withRecipient()
    conversions.record.mockResolvedValueOnce(err(databaseError('x')))
    expectErr(await T.attribute({ ...base, ref }, NOW), 'DATABASE_ERROR')
  })
})

describe('onEmailEvent()', () => {
  const event = (type: string) => ({ type, data: { email_id: 'em1' } })

  it.each([
    ['email.delivered', ['emailDeliveredAt']],
    ['email.opened', ['emailDeliveredAt', 'emailOpenedAt']],
    ['email.clicked', ['emailDeliveredAt', 'emailOpenedAt', 'emailClickedAt']],
    ['email.bounced', ['emailBouncedAt']],
    ['email.complained', ['unsubscribedAt']],
  ])('%s should stamp %j', async (type, fields) => {
    recipients.findByProviderMessageId.mockResolvedValue(
      ok(createFakeCrmCampaignRecipient({ id: 'r1' })),
    )
    expect(expectOk(await T.onEmailEvent(event(type), NOW))).toBe(true)
    expect(recipients.markFirst.mock.calls.map((c) => c[1])).toEqual(fields)
  })

  it('should ignore unknown messages and events', async () => {
    recipients.findByProviderMessageId.mockResolvedValue(ok(null))
    expect(expectOk(await T.onEmailEvent(event('email.delivered'), NOW))).toBe(
      false,
    )
    recipients.findByProviderMessageId.mockResolvedValue(
      ok(createFakeCrmCampaignRecipient()),
    )
    expect(expectOk(await T.onEmailEvent(event('email.sent'), NOW))).toBe(false)
    recipients.findByProviderMessageId.mockResolvedValue(
      err(databaseError('x')),
    )
    expectErr(await T.onEmailEvent(event('email.sent'), NOW), 'DATABASE_ERROR')
  })
})

describe('onWhatsAppStatus()', () => {
  it('should stamp delivered and read', async () => {
    recipients.findByProviderMessageId.mockResolvedValue(
      ok(createFakeCrmCampaignRecipient({ id: 'r1' })),
    )
    expectOk(await T.onWhatsAppStatus('wa1', 'DELIVERED', NOW))
    expect(recipients.markFirst.mock.calls.map((c) => c[1])).toEqual([
      'whatsappDeliveredAt',
    ])
    expectOk(await T.onWhatsAppStatus('wa1', 'READ', NOW))
    expect(recipients.markFirst.mock.calls.map((c) => c[1])).toEqual([
      'whatsappDeliveredAt',
      'whatsappDeliveredAt',
      'whatsappReadAt',
    ])
  })

  it('should record a failure that arrives after the send', async () => {
    recipients.findByProviderMessageId.mockResolvedValue(
      ok(createFakeCrmCampaignRecipient({ id: 'r1' })),
    )
    recipients.markFailed.mockResolvedValue(ok(undefined))
    expect(
      expectOk(await T.onWhatsAppStatus('wa1', 'FAILED', NOW, 'Meta 131026')),
    ).toBe(true)
    expect(recipients.markFailed).toHaveBeenCalledWith(
      'r1',
      'WHATSAPP',
      'Meta 131026',
    )
  })

  it('should not fail a message that was already delivered', async () => {
    recipients.findByProviderMessageId.mockResolvedValue(
      ok(
        createFakeCrmCampaignRecipient({ id: 'r1', whatsappDeliveredAt: NOW }),
      ),
    )
    expect(expectOk(await T.onWhatsAppStatus('wa1', 'FAILED', NOW))).toBe(false)
    expect(recipients.markFailed).not.toHaveBeenCalled()
  })

  it('should ignore other statuses and unknown messages', async () => {
    expect(expectOk(await T.onWhatsAppStatus('wa1', 'SENT', NOW))).toBe(false)
    recipients.findByProviderMessageId.mockResolvedValue(ok(null))
    expect(expectOk(await T.onWhatsAppStatus('wa1', 'READ', NOW))).toBe(false)
    recipients.findByProviderMessageId.mockResolvedValue(
      err(databaseError('x')),
    )
    expectErr(await T.onWhatsAppStatus('wa1', 'READ', NOW), 'DATABASE_ERROR')
  })
})

describe('onWhatsAppInbound()', () => {
  const input = { workspaceId: 'ws1', waId: '5511', conversationId: 'conv1' }

  it('should mark the reply, link the conversation and log on the person', async () => {
    recipients.listAwaitingReply.mockResolvedValue(
      ok([
        {
          ...createFakeCrmCampaignRecipient({
            id: 'r1',
            campaignId: 'c1',
            personId: 'p1',
          }),
          campaign: campaign({ name: 'Black Friday' }),
        },
      ]),
    )
    recipients.markReplied.mockResolvedValue(ok(undefined))
    expect(expectOk(await T.onWhatsAppInbound(input, NOW))).toBe(true)
    expect(recipients.markReplied).toHaveBeenCalledWith('r1', {
      at: NOW,
      conversationId: 'conv1',
    })
    expect(CrmActivityRepository.record).toHaveBeenCalledWith(
      expect.objectContaining({
        personId: 'p1',
        summary: 'respondeu pelo WhatsApp à campanha Black Friday',
      }),
    )
    expect(recipients.listAwaitingReply.mock.calls[0][2]).toEqual(
      new Date(NOW.getTime() - 30 * 24 * 3_600_000),
    )
  })

  it('should skip the timeline without a person and ignore strangers', async () => {
    recipients.listAwaitingReply.mockResolvedValue(
      ok([
        {
          ...createFakeCrmCampaignRecipient({ id: 'r1' }),
          campaign: campaign(),
        },
      ]),
    )
    recipients.markReplied.mockResolvedValue(ok(undefined))
    expect(expectOk(await T.onWhatsAppInbound(input, NOW))).toBe(true)
    expect(CrmActivityRepository.record).not.toHaveBeenCalled()

    recipients.listAwaitingReply.mockResolvedValue(ok([]))
    expect(expectOk(await T.onWhatsAppInbound(input, NOW))).toBe(false)
  })

  it('should propagate failures', async () => {
    recipients.listAwaitingReply.mockResolvedValue(err(databaseError('x')))
    expectErr(await T.onWhatsAppInbound(input, NOW), 'DATABASE_ERROR')
    recipients.listAwaitingReply.mockResolvedValue(
      ok([
        {
          ...createFakeCrmCampaignRecipient({ id: 'r1' }),
          campaign: campaign(),
        },
      ]),
    )
    recipients.markReplied.mockResolvedValue(err(databaseError('x')))
    expectErr(await T.onWhatsAppInbound(input, NOW), 'DATABASE_ERROR')
  })
})

describe('site destinations', () => {
  const site = (overrides?: Partial<CrmCampaign>) =>
    campaign({
      destinationType: 'SITE_PAGE',
      formId: null,
      siteId: 'site1',
      sitePageId: 'contato',
      ...overrides,
    })

  it('should redirect a click to the site page with UTMs and the token', async () => {
    lookup.findSite.mockResolvedValue(ok(createFakeCampaignSite()))
    withRecipient(site())
    const token = createCampaignLinkToken('r1', 'WHATSAPP')
    const url = new URL(expectOk(await T.resolveClick(token, NOW)))
    expect(url.pathname).toBe('/s/clinica/contato')
    expect(url.searchParams.get('utm_source')).toBe('whatsapp')
    expect(url.searchParams.get('utm_campaign')).toBe('bf')
    expect(url.searchParams.get('stc')).toBe(token)
  })

  it('should refuse a click when the page is not live or the site is gone', async () => {
    const token = createCampaignLinkToken('r1', 'EMAIL')
    lookup.findSite.mockResolvedValue(ok(createFakeCampaignSite()))
    withRecipient(site({ sitePageId: 'nova' }))
    expectErr(await T.resolveClick(token, NOW), 'CRM_CAMPAIGN_LINK_INVALID')

    lookup.findSite.mockResolvedValue(ok(null))
    withRecipient(site())
    expectErr(await T.resolveClick(token, NOW), 'CRM_CAMPAIGN_LINK_INVALID')

    lookup.findSite.mockResolvedValue(err(databaseError('x')))
    expectErr(await T.resolveClick(token, NOW), 'DATABASE_ERROR')
  })

  it('should attribute a site view and convert on the chosen page', async () => {
    withRecipient(site())
    const ref = createCampaignLinkToken('r1', 'EMAIL')
    expect(
      expectOk(
        await T.attribute(
          {
            workspaceId: 'ws1',
            kind: 'SITE_VIEW',
            sourceRef: 'hash:contato',
            siteId: 'site1',
            sitePageId: 'contato',
            ref: { ref },
          },
          NOW,
        ),
      ),
    ).toBe(true)
    expect(conversions.record).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'SITE_VIEW',
        siteId: 'site1',
        sitePageId: 'contato',
        formId: null,
        channel: 'EMAIL',
      }),
    )
    expect(recipients.markFirst).toHaveBeenCalledWith(
      { id: 'r1' },
      'convertedAt',
      NOW,
    )

    // Another page of the same site counts, without converting.
    recipients.markFirst.mockClear()
    expectOk(
      await T.attribute(
        {
          workspaceId: 'ws1',
          kind: 'SITE_VIEW',
          sourceRef: 'hash:home',
          siteId: 'site1',
          sitePageId: 'home',
          ref: { ref },
        },
        NOW,
      ),
    )
    expect(recipients.markFirst).not.toHaveBeenCalled()
  })

  it('should attribute a form sent on a site page through the slug', async () => {
    lookup.findSiteIdBySlug.mockResolvedValue(ok('site1'))
    campaigns.findBySlug.mockResolvedValue(ok(site()))
    expect(
      expectOk(
        await T.attributeSiteForm(
          {
            workspaceId: 'ws1',
            submissionId: 'sub9',
            formId: 'f7',
            leadId: 'lead9',
            ref: {
              utmCampaign: 'bf',
              utmSource: 'email',
              siteSlug: 'clinica',
              sitePageId: 'home',
            },
          },
          NOW,
        ),
      ),
    ).toBe(true)
    expect(lookup.findSiteIdBySlug).toHaveBeenCalledWith('ws1', 'clinica')
    expect(conversions.record).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'SITE_FORM_SUBMISSION',
        sourceRef: 'sub9',
        siteId: 'site1',
        sitePageId: 'home',
        formId: 'f7',
        leadId: 'lead9',
        channel: 'EMAIL',
      }),
    )
  })

  it('should skip site forms without a slug, of an unknown site or on failure', async () => {
    const input = {
      workspaceId: 'ws1',
      submissionId: 's',
      formId: 'f1',
      ref: { utmCampaign: 'bf', siteSlug: 'clinica' },
    }
    expect(
      expectOk(
        await T.attributeSiteForm(
          { ...input, ref: { utmCampaign: 'bf' } },
          NOW,
        ),
      ),
    ).toBe(false)
    lookup.findSiteIdBySlug.mockResolvedValueOnce(ok(null))
    expect(expectOk(await T.attributeSiteForm(input, NOW))).toBe(false)
    lookup.findSiteIdBySlug.mockResolvedValueOnce(err(databaseError('x')))
    expectErr(await T.attributeSiteForm(input, NOW), 'DATABASE_ERROR')
  })
})

describe('matchesDestination() / convertsRecipient()', () => {
  const form = {
    destinationType: 'FORM' as const,
    formId: 'f1',
    siteId: null,
  }
  const onSite = {
    destinationType: 'SITE_PAGE' as const,
    formId: null,
    siteId: 's1',
  }

  it('should match each kind to its destination', () => {
    expect(
      matchesDestination(form, { kind: 'FORM_SUBMISSION', formId: 'f1' }),
    ).toBe(true)
    expect(
      matchesDestination(form, {
        kind: 'SITE_FORM_SUBMISSION',
        formId: 'f1',
        siteId: 'x',
      }),
    ).toBe(true)
    expect(matchesDestination(form, { kind: 'SITE_VIEW', siteId: 's1' })).toBe(
      false,
    )
    expect(
      matchesDestination(onSite, { kind: 'SITE_VIEW', siteId: 's1' }),
    ).toBe(true)
    expect(
      matchesDestination(onSite, { kind: 'SITE_VIEW', siteId: 's2' }),
    ).toBe(false)
    expect(
      matchesDestination(onSite, {
        kind: 'SITE_FORM_SUBMISSION',
        siteId: 's1',
        formId: 'any',
      }),
    ).toBe(true)
    expect(
      matchesDestination(onSite, { kind: 'FORM_SUBMISSION', formId: 'f1' }),
    ).toBe(false)
    expect(matchesDestination(onSite, { kind: 'LANDING_VIEW' })).toBe(false)
  })

  it('should convert on forms and the chosen site page, never on legacy landing views', () => {
    expect(
      convertsRecipient(
        { destinationType: 'FORM', sitePageId: null },
        { kind: 'LANDING_VIEW' },
      ),
    ).toBe(false)
    expect(
      convertsRecipient(
        { destinationType: 'SITE_PAGE', sitePageId: 'p1' },
        { kind: 'SITE_VIEW', sitePageId: 'p1' },
      ),
    ).toBe(true)
    expect(
      convertsRecipient(
        { destinationType: 'SITE_PAGE', sitePageId: 'p1' },
        { kind: 'SITE_VIEW', sitePageId: 'p2' },
      ),
    ).toBe(false)
    expect(
      convertsRecipient(
        { destinationType: 'FORM', sitePageId: null },
        { kind: 'SITE_FORM_SUBMISSION' },
      ),
    ).toBe(true)
  })
})

describe('resolveLinkClick()', () => {
  const URL_A = 'https://site.com/oferta'
  const origin = { ipAddress: '1.2.3.4', userAgent: 'UA' }
  const token = (id = 'r1', url = URL_A) =>
    createCampaignTrackedLinkToken(id, url)

  function recipientSentAt(emailSentAt: Date | null) {
    recipients.findById.mockResolvedValue(
      ok(
        createFakeCrmCampaignRecipient({
          id: 'r1',
          campaignId: 'c1',
          workspaceId: 'ws1',
          leadId: 'lead1',
          email: 'ana@exemplo.com',
          emailSentAt,
        }),
      ),
    )
  }

  beforeEach(() => {
    linkClicks.record.mockResolvedValue(ok({} as never))
    recipients.markFirst.mockResolvedValue(ok(true))
  })

  it('audits the click, marks the funnel and fires learn-more', async () => {
    recipientSentAt(new Date(NOW.getTime() - 60_000))
    expect(
      expectOk(await T.resolveLinkClick(token(), URL_A, NOW, origin)),
    ).toBe(URL_A)
    expect(linkClicks.record).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      campaignId: 'c1',
      recipientId: 'r1',
      url: URL_A,
      clickedAt: NOW,
      ...origin,
    })
    expect(recipients.markFirst).toHaveBeenCalledWith(
      { id: 'r1' },
      'emailClickedAt',
      NOW,
    )
    expect(triggerLearnMoreClick).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'campaign_click', refId: 'r1' }),
    )
  })

  it('still audits but never fires learn-more for a security scanner', async () => {
    recipientSentAt(new Date(NOW.getTime() - 2_000))
    expectOk(await T.resolveLinkClick(token(), URL_A, NOW, origin))
    expect(linkClicks.record).toHaveBeenCalled()
    expect(triggerLearnMoreClick).not.toHaveBeenCalled()
  })

  it('does not break the redirect when the audit row fails', async () => {
    recipientSentAt(new Date(NOW.getTime() - 60_000))
    linkClicks.record.mockResolvedValueOnce(err(databaseError('x')))
    expect(
      expectOk(await T.resolveLinkClick(token(), URL_A, NOW, origin)),
    ).toBe(URL_A)
  })

  it('rejects a tampered destination, an unknown recipient and a lookup error', async () => {
    expectErr(
      await T.resolveLinkClick(token(), 'https://evil.com', NOW, origin),
      'CRM_CAMPAIGN_LINK_INVALID',
    )
    recipients.findById.mockResolvedValueOnce(ok(null))
    expectErr(
      await T.resolveLinkClick(token(), URL_A, NOW, origin),
      'CRM_CAMPAIGN_LINK_INVALID',
    )
    recipients.findById.mockResolvedValueOnce(err(databaseError('x')))
    expectErr(
      await T.resolveLinkClick(token(), URL_A, NOW, origin),
      'DATABASE_ERROR',
    )
    expect(linkClicks.record).not.toHaveBeenCalled()
  })

  it('rejects a signed non-web destination', async () => {
    recipientSentAt(new Date(NOW.getTime() - 60_000))
    expectErr(
      await T.resolveLinkClick(
        token('r1', 'javascript:alert(1)'),
        'javascript:alert(1)',
        NOW,
        origin,
      ),
      'CRM_CAMPAIGN_LINK_INVALID',
    )
    expect(linkClicks.record).not.toHaveBeenCalled()
  })

  it('only redirects on test-send links', async () => {
    expect(
      expectOk(
        await T.resolveLinkClick(token(testLinkId('u1')), URL_A, NOW, origin),
      ),
    ).toBe(URL_A)
    expect(recipients.findById).not.toHaveBeenCalled()
    expect(linkClicks.record).not.toHaveBeenCalled()
  })
})

describe('workflow automation triggers', () => {
  const emitted = () =>
    vi.mocked(emitCampaignRecipientTrigger).mock.calls.map(([call]) => ({
      kind: call.kind,
      channel: call.channel,
      once: call.once,
    }))

  beforeEach(() => {
    recipients.findByProviderMessageId.mockResolvedValue(
      ok(createFakeCrmCampaignRecipient({ id: 'r1' })),
    )
  })

  it('emits email-opened on the first open of the pixel only', async () => {
    await T.recordOpen(createCampaignLinkToken('r1', 'EMAIL'), NOW)
    expect(emitted()).toEqual([
      { kind: 'email-opened', channel: 'EMAIL', once: 'opened' },
    ])

    vi.mocked(emitCampaignRecipientTrigger).mockClear()
    recipients.markFirst.mockResolvedValue(ok(false))
    await T.recordOpen(createCampaignLinkToken('r1', 'EMAIL'), NOW)
    expect(emitted()).toEqual([])
  })

  it('emits delivered for a Resend delivery and opened for an open', async () => {
    await T.onEmailEvent(
      { type: 'email.delivered', data: { email_id: 'em1' } },
      NOW,
    )
    expect(emitted()).toEqual([
      { kind: 'message-delivered', channel: 'EMAIL', once: 'delivered' },
    ])

    vi.mocked(emitCampaignRecipientTrigger).mockClear()
    await T.onEmailEvent(
      { type: 'email.opened', data: { email_id: 'em1' } },
      NOW,
    )
    expect(emitted()).toEqual([
      { kind: 'message-delivered', channel: 'EMAIL', once: 'delivered' },
      { kind: 'email-opened', channel: 'EMAIL', once: 'opened' },
    ])
  })

  it('does not emit again for a stage that was already stamped', async () => {
    recipients.markFirst.mockResolvedValue(ok(false))
    await T.onEmailEvent(
      { type: 'email.delivered', data: { email_id: 'em1' } },
      NOW,
    )
    expect(emitted()).toEqual([])
  })

  it('emits delivered then read for WhatsApp receipts', async () => {
    await T.onWhatsAppStatus('wa1', 'READ', NOW)
    expect(emitted()).toEqual([
      { kind: 'message-delivered', channel: 'WHATSAPP', once: 'delivered' },
      { kind: 'message-read', channel: 'WHATSAPP', once: 'read' },
    ])
  })

  it('emits nothing for a failed WhatsApp message', async () => {
    recipients.markFailed.mockResolvedValue(ok(undefined))
    await T.onWhatsAppStatus('wa1', 'FAILED', NOW, 'Meta 131026')
    expect(emitted()).toEqual([])
  })

  it('emits email-opened and link-clicked for a real click, not for a scanner', async () => {
    const URL_A = 'https://site.com/oferta'
    recipients.findById.mockResolvedValue(
      ok(
        createFakeCrmCampaignRecipient({
          id: 'r1',
          workspaceId: 'ws1',
          emailSentAt: new Date(NOW.getTime() - 60_000),
        }),
      ),
    )
    linkClicks.record.mockResolvedValue(ok({} as never))

    await T.resolveLinkClick(
      createCampaignTrackedLinkToken('r1', URL_A),
      URL_A,
      NOW,
      { ipAddress: null, userAgent: null },
    )
    expect(emitted().map((call) => call.kind)).toEqual([
      'email-opened',
      'link-clicked',
    ])
    expect(
      vi.mocked(emitCampaignRecipientTrigger).mock.calls[1]?.[0].data,
    ).toEqual({ url: URL_A })

    vi.mocked(emitCampaignRecipientTrigger).mockClear()
    recipients.findById.mockResolvedValue(
      ok(
        createFakeCrmCampaignRecipient({
          id: 'r1',
          workspaceId: 'ws1',
          emailSentAt: new Date(NOW.getTime() - 2_000),
        }),
      ),
    )
    await T.resolveLinkClick(
      createCampaignTrackedLinkToken('r1', URL_A),
      URL_A,
      NOW,
      { ipAddress: null, userAgent: null },
    )
    expect(emitted()).toEqual([])
  })
})
