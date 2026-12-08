import type { Browser } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  seedCrmCampaign,
  seedCrmCampaignRecipient,
} from '@/src/__tests__/factories/crm-campaign.factory'
import {
  seedCrmNewsletter,
  seedCrmNewsletterIssue,
  seedCrmNewsletterSubscriber,
} from '@/src/__tests__/factories/newsletter-nl-core.factory'
import { seedIssueRecipient } from '@/src/__tests__/factories/newsletter2-engage.factory'
import { launchBrowser, signedInContext } from '@/src/__tests__/helpers/browser'
import { authenticatedOwner, defaultHeaders } from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import { createCampaignTrackedLinkToken } from '@/src/lib/crm-campaign/tokens'
import { prisma } from '@/src/lib/prisma'

let browser: Browser

beforeAll(async () => {
  browser = await launchBrowser()
}, 60_000)

afterAll(async () => {
  await browser?.close()
})

const sentAt = new Date(Date.now() - 60 * 60_000)

async function clickLink(recipientId: string, url: string) {
  const token = createCampaignTrackedLinkToken(recipientId, url)
  const res = await fetch(
    `${BASE_URL}/api/crm/campaigns/l/${token}?u=${encodeURIComponent(url)}`,
    { headers: defaultHeaders, redirect: 'manual' },
  )
  expect(res.status).toBe(302)
}

describe('E-mail link tracking (browser)', () => {
  it('should show who clicked which link on the campaign dashboard and filter by link', async () => {
    const { user, workspace } = await authenticatedOwner()
    const campaign = await seedCrmCampaign(workspace.id, user.id, {
      name: 'Oferta de dezembro',
      status: 'COMPLETED',
      emailEnabled: true,
    })
    const ana = await seedCrmCampaignRecipient(campaign, {
      name: 'Ana Souza',
      email: 'ana@example.com',
      emailStatus: 'SENT',
      emailSentAt: sentAt,
    })
    const bruno = await seedCrmCampaignRecipient(campaign, {
      name: 'Bruno Lima',
      email: 'bruno@example.com',
      emailStatus: 'SENT',
      emailSentAt: sentAt,
    })
    const promo = 'https://example.com/promo'
    const guia = 'https://example.com/guia'
    await clickLink(ana.id, promo)
    await clickLink(bruno.id, guia)

    const context = await signedInContext(browser, user.cookie)
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(30_000)
      await page.goto(
        `${BASE_URL}/${workspace.slug}/crm/campaigns/${campaign.id}`,
        { waitUntil: 'load' },
      )

      const section = page.getByRole('region', { name: 'Cliques nos links' })
      await section.waitFor({ state: 'visible' })
      await section.getByText(/Ana Souza/).waitFor()
      await section.getByText(/Bruno Lima/).waitFor()
      await section.getByText(promo, { exact: true }).waitFor()
      await section.getByText(guia, { exact: true }).waitFor()

      await section.getByLabel('Filtrar por link').fill(promo)
      await section.getByText(/Bruno Lima/).waitFor({ state: 'detached' })
      await section.getByText(/Ana Souza/).waitFor()
      expect(await section.getByText(/Ana Souza/).count()).toBe(1)
    } finally {
      await context.close()
    }
  })

  it('should show the empty state when nobody clicked yet', async () => {
    const { user, workspace } = await authenticatedOwner()
    const campaign = await seedCrmCampaign(workspace.id, user.id, {
      name: 'Sem cliques',
      status: 'COMPLETED',
      emailEnabled: true,
    })
    await seedCrmCampaignRecipient(campaign, {
      emailStatus: 'SENT',
      emailSentAt: sentAt,
    })

    const context = await signedInContext(browser, user.cookie)
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(30_000)
      await page.goto(
        `${BASE_URL}/${workspace.slug}/crm/campaigns/${campaign.id}`,
        { waitUntil: 'load' },
      )
      await page
        .getByText('Nenhum clique registrado nos links ainda.')
        .waitFor({ state: 'visible' })
    } finally {
      await context.close()
    }
  })

  it('should show the click rate of campaigns and newsletters together on the overview', async () => {
    const { user, workspace } = await authenticatedOwner()
    // Campaigns: 2 delivered, 1 clicked (50%).
    const campaign = await seedCrmCampaign(workspace.id, user.id, {
      name: 'Taxa',
      status: 'COMPLETED',
    })
    await seedCrmCampaignRecipient(campaign, {
      emailStatus: 'SENT',
      emailSentAt: sentAt,
      emailDeliveredAt: sentAt,
      emailClickedAt: sentAt,
    })
    await seedCrmCampaignRecipient(campaign, {
      emailStatus: 'SENT',
      emailSentAt: sentAt,
      emailDeliveredAt: sentAt,
    })
    // Newsletter: 2 delivered, 0 clicked → joined: 1 of 4 = 25%.
    const newsletter = await seedCrmNewsletter(workspace.id, user.id)
    const issue = await seedCrmNewsletterIssue(
      newsletter.id,
      workspace.id,
      user.id,
      { status: 'SENT', sentAt },
    )
    for (const email of ['a@example.com', 'b@example.com']) {
      const subscriber = await seedCrmNewsletterSubscriber(
        newsletter.id,
        workspace.id,
        { email },
      )
      const recipient = await seedIssueRecipient(
        newsletter,
        issue.id,
        subscriber,
      )
      await prisma.crmNewsletterIssueRecipient.update({
        where: { id: recipient.id },
        data: { deliveredAt: sentAt },
      })
    }

    const context = await signedInContext(browser, user.cookie)
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(30_000)
      await page.goto(`${BASE_URL}/${workspace.slug}/crm/campaigns/overview`, {
        waitUntil: 'load',
      })
      await page.getByText('Taxa de clique').waitFor({ state: 'visible' })
      await page.getByText('25,0%', { exact: true }).waitFor()
      await page
        .getByText('Campanhas 50,0% · Newsletters 0,0%')
        .waitFor({ state: 'visible' })
    } finally {
      await context.close()
    }
  })
})
