import { describe, expect, it } from 'vitest'
import {
  seedCrmCampaign,
  seedCrmCampaignRecipient,
} from '@/src/__tests__/factories/crm-campaign.factory'
import {
  authenticatedOwner,
  defaultHeaders,
  getJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import { createCampaignTrackedLinkToken } from '@/src/lib/crm-campaign/tokens'
import { prisma } from '@/src/lib/prisma'
import { testLinkId } from '@/src/lib/tracked-link-token'

const DESTINATION = 'https://example.com/oferta?a=1&b=2'

async function seed() {
  const { user, workspace } = await authenticatedOwner()
  const campaign = await seedCrmCampaign(workspace.id, user.id, {
    emailEnabled: true,
  })
  const recipient = await seedCrmCampaignRecipient(campaign, {
    name: 'Ana Souza',
    email: 'ana@example.com',
    emailStatus: 'SENT',
    emailSentAt: new Date(Date.now() - 60 * 60_000),
  })
  return { user, workspace, campaign, recipient }
}

const click = (token: string, url: string, headers = {}) =>
  fetch(
    `${BASE_URL}/api/crm/campaigns/l/${token}?u=${encodeURIComponent(url)}`,
    { headers: { ...defaultHeaders, ...headers }, redirect: 'manual' },
  )

describe('/api/crm/campaigns/l — audited template links', () => {
  it('should redirect, audit who/when and mark the funnel', async () => {
    const { recipient, campaign } = await seed()
    const res = await click(
      createCampaignTrackedLinkToken(recipient.id, DESTINATION),
      DESTINATION,
      { 'x-forwarded-for': '203.0.113.9, 10.0.0.1', 'user-agent': 'e2e-UA' },
    )
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(DESTINATION)

    const rows = await prisma.crmCampaignLinkClick.findMany({
      where: { campaignId: campaign.id },
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      recipientId: recipient.id,
      url: DESTINATION,
      ipAddress: '203.0.113.9',
      userAgent: 'e2e-UA',
    })
    const after = await prisma.crmCampaignRecipient.findUniqueOrThrow({
      where: { id: recipient.id },
    })
    expect(after.emailClickedAt).not.toBeNull()
    expect(after.emailOpenedAt).not.toBeNull()
  })

  it('should audit every click while the funnel keeps the first one', async () => {
    const { recipient, campaign } = await seed()
    const token = createCampaignTrackedLinkToken(recipient.id, DESTINATION)
    await click(token, DESTINATION)
    const first = (
      await prisma.crmCampaignRecipient.findUniqueOrThrow({
        where: { id: recipient.id },
      })
    ).emailClickedAt
    await click(token, DESTINATION)
    expect(
      await prisma.crmCampaignLinkClick.count({
        where: { campaignId: campaign.id },
      }),
    ).toBe(2)
    expect(
      (
        await prisma.crmCampaignRecipient.findUniqueOrThrow({
          where: { id: recipient.id },
        })
      ).emailClickedAt,
    ).toEqual(first)
  })

  it('should refuse a changed destination, a bad token and a non-web URL', async () => {
    const { recipient, campaign } = await seed()
    const token = createCampaignTrackedLinkToken(recipient.id, DESTINATION)
    expect((await click(token, 'https://evil.example.org')).status).toBe(404)
    expect((await click('nope.bad', DESTINATION)).status).toBe(404)
    expect(
      (
        await click(
          createCampaignTrackedLinkToken(recipient.id, 'javascript:1'),
          'javascript:1',
        )
      ).status,
    ).toBe(404)
    expect(
      await prisma.crmCampaignLinkClick.count({
        where: { campaignId: campaign.id },
      }),
    ).toBe(0)
  })

  it('should only redirect on test-send links, with no audit row', async () => {
    const { campaign } = await seed()
    const res = await click(
      createCampaignTrackedLinkToken(testLinkId('some-user'), DESTINATION),
      DESTINATION,
    )
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(DESTINATION)
    expect(
      await prisma.crmCampaignLinkClick.count({
        where: { campaignId: campaign.id },
      }),
    ).toBe(0)
  })
})

describe('GET /api/workspaces/:id/crm/campaigns/:id/link-clicks', () => {
  it('should list who clicked which link, newest first, with a url filter', async () => {
    const { user, workspace, campaign, recipient } = await seed()
    const other = 'https://example.com/outra'
    await click(
      createCampaignTrackedLinkToken(recipient.id, DESTINATION),
      DESTINATION,
    )
    await click(createCampaignTrackedLinkToken(recipient.id, other), other)

    const base = `/api/workspaces/${workspace.id}/crm/campaigns/${campaign.id}/link-clicks`
    const all = (await (await getJson(base, user.cookie)).json()).data
    expect(all.total).toBe(2)
    expect(all.items[0]).toMatchObject({
      recipientId: recipient.id,
      name: 'Ana Souza',
      email: 'ana@example.com',
      url: other,
    })
    expect(new Date(all.items[0].clickedAt).getTime()).toBeGreaterThanOrEqual(
      new Date(all.items[1].clickedAt).getTime(),
    )

    const filtered = (
      await (
        await getJson(
          `${base}?url=${encodeURIComponent(DESTINATION)}`,
          user.cookie,
        )
      ).json()
    ).data
    expect(filtered.total).toBe(1)
    expect(filtered.items[0].url).toBe(DESTINATION)
  })

  it('should require a session and hide other workspaces', async () => {
    const { workspace, campaign } = await seed()
    const base = `/api/workspaces/${workspace.id}/crm/campaigns/${campaign.id}/link-clicks`
    expect((await getJson(base, '')).status).toBe(401)

    const stranger = await authenticatedOwner()
    expect([403, 404]).toContain(
      (await getJson(base, stranger.user.cookie)).status,
    )
  })
})
