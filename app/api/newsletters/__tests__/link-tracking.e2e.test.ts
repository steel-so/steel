import { describe, expect, it } from 'vitest'
import {
  seedCrmNewsletter,
  seedCrmNewsletterIssue,
  seedCrmNewsletterSubscriber,
} from '@/src/__tests__/factories/newsletter-nl-core.factory'
import { seedWelcomeStep } from '@/src/__tests__/factories/newsletter2-automation.factory'
import { seedIssueRecipient } from '@/src/__tests__/factories/newsletter2-engage.factory'
import { seedWelcomeDelivery } from '@/src/__tests__/factories/newsletter3-welcome-bridge.factory'
import { authenticatedOwner, defaultHeaders } from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import { createCampaignTrackedLinkToken } from '@/src/lib/crm-campaign/tokens'
import {
  createNewsletterTrackedLinkToken,
  welcomeLinkId,
} from '@/src/lib/crm-newsletter/tracked-links'
import { prisma } from '@/src/lib/prisma'
import { testLinkId } from '@/src/lib/tracked-link-token'

const DESTINATION = 'https://example.com/post?a=1&b=2'

async function seed() {
  const { user, workspace } = await authenticatedOwner()
  const newsletter = await seedCrmNewsletter(workspace.id, user.id)
  const subscriber = await seedCrmNewsletterSubscriber(
    newsletter.id,
    workspace.id,
    { email: 'leitor@example.com', name: 'Leitor' },
  )
  const issue = await seedCrmNewsletterIssue(
    newsletter.id,
    workspace.id,
    user.id,
    { status: 'SENT', sentAt: new Date() },
  )
  const recipient = await seedIssueRecipient(newsletter, issue.id, subscriber)
  return { user, workspace, newsletter, subscriber, issue, recipient }
}

const click = (token: string, url: string, headers = {}) =>
  fetch(`${BASE_URL}/api/newsletters/l/${token}?u=${encodeURIComponent(url)}`, {
    headers: { ...defaultHeaders, ...headers },
    redirect: 'manual',
  })

describe('/api/newsletters/l — audited issue links', () => {
  it('should redirect, audit the click and update recipient and subscriber', async () => {
    const { recipient, issue, subscriber } = await seed()
    const res = await click(
      createNewsletterTrackedLinkToken(recipient.id, DESTINATION),
      DESTINATION,
      { 'x-forwarded-for': '203.0.113.7', 'user-agent': 'e2e-UA' },
    )
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(DESTINATION)

    const rows = await prisma.crmNewsletterLinkClick.findMany({
      where: { issueId: issue.id },
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      recipientId: recipient.id,
      url: DESTINATION,
      ipAddress: '203.0.113.7',
      userAgent: 'e2e-UA',
    })
    const after = await prisma.crmNewsletterIssueRecipient.findUniqueOrThrow({
      where: { id: recipient.id },
    })
    expect(after.clickedAt).not.toBeNull()
    expect(after.openedAt).not.toBeNull()
    const sub = await prisma.crmNewsletterSubscriber.findUniqueOrThrow({
      where: { id: subscriber.id },
    })
    expect(sub.lastClickedAt).not.toBeNull()
  })

  it('should refuse a changed destination, a bad token and a non-web URL', async () => {
    const { recipient, issue } = await seed()
    const token = createNewsletterTrackedLinkToken(recipient.id, DESTINATION)
    expect((await click(token, 'https://evil.example.org')).status).toBe(404)
    expect((await click('nope.bad', DESTINATION)).status).toBe(404)
    expect(
      (
        await click(
          createNewsletterTrackedLinkToken(recipient.id, 'javascript:1'),
          'javascript:1',
        )
      ).status,
    ).toBe(404)
    expect(
      await prisma.crmNewsletterLinkClick.count({
        where: { issueId: issue.id },
      }),
    ).toBe(0)
  })

  it('should not accept a campaign-signed token', async () => {
    const { recipient } = await seed()
    const token = createCampaignTrackedLinkToken(recipient.id, DESTINATION)
    expect((await click(token, DESTINATION)).status).toBe(404)
  })

  it('should only redirect on test-send links, with no audit row', async () => {
    const { issue } = await seed()
    const res = await click(
      createNewsletterTrackedLinkToken(testLinkId('some-user'), DESTINATION),
      DESTINATION,
    )
    expect(res.status).toBe(302)
    expect(
      await prisma.crmNewsletterLinkClick.count({
        where: { issueId: issue.id },
      }),
    ).toBe(0)
  })
})

describe('/api/newsletters/l — audited welcome links', () => {
  it('should audit the click on the welcome delivery', async () => {
    const { user, newsletter, subscriber } = await seed()
    const step = await seedWelcomeStep(newsletter, user.id)
    const delivery = await seedWelcomeDelivery(newsletter, step, subscriber)

    const res = await click(
      createNewsletterTrackedLinkToken(welcomeLinkId(delivery.id), DESTINATION),
      DESTINATION,
      { 'user-agent': 'e2e-UA' },
    )
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(DESTINATION)

    const rows = await prisma.crmNewsletterWelcomeLinkClick.findMany({
      where: { deliveryId: delivery.id },
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      stepId: step.id,
      url: DESTINATION,
      userAgent: 'e2e-UA',
    })
    const after = await prisma.crmNewsletterWelcomeDelivery.findUniqueOrThrow({
      where: { id: delivery.id },
    })
    expect(after.clickedAt).not.toBeNull()
    expect(after.openedAt).not.toBeNull()
  })

  it('should answer 404 for an unknown welcome delivery', async () => {
    const res = await click(
      createNewsletterTrackedLinkToken(welcomeLinkId('missing'), DESTINATION),
      DESTINATION,
    )
    expect(res.status).toBe(404)
  })
})
