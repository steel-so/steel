import type { Browser } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { sampleDocumentContent } from '@/src/__tests__/factories/document-backend.factory'
import { launchBrowser, signedInContext } from '@/src/__tests__/helpers/browser'
import {
  authenticatedOwner,
  getJson,
  postJson,
  putJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

/**
 * A lead's proposal opened in a real browser: the first read of the link is
 * the moment the funnel learns the proposal waits for the customer
 * (PROPOSAL_AWAITING_APPROVAL), and it must not break the page or the lead.
 */
const HUMAN_USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'

describe('proposal link of a lead (Chromium)', () => {
  let browser: Browser

  beforeAll(async () => {
    browser = await launchBrowser()
  }, 60_000)

  afterAll(async () => {
    await browser?.close()
  })

  it('renders the proposal, marks it VIEWED and leaves the lead in PROPOSAL_SENT', async () => {
    const { user, workspace } = await authenticatedOwner()
    const crm = `/api/workspaces/${workspace.id}/crm`
    const leadRoot = `${crm}/leads`

    const lead = (
      await (
        await postJson(
          leadRoot,
          { name: 'Jane Doe', emails: ['jane@acme.com'], source: 'Indicação' },
          user.cookie,
        )
      ).json()
    ).data
    await postJson(
      `${leadRoot}/${lead.id}/contact-attempts`,
      { contactedWith: 'Jane', channel: 'WHATSAPP', outcome: 'ATTEMPTED' },
      user.cookie,
    )
    await postJson(
      `${leadRoot}/${lead.id}/contact-attempts`,
      { contactedWith: 'Jane', channel: 'WHATSAPP', outcome: 'REACHED' },
      user.cookie,
    )
    await putJson(
      `${leadRoot}/${lead.id}/qualification`,
      { decisionMakerName: 'Carlos', decisionMakerRole: 'CTO' },
      user.cookie,
    )
    await postJson(
      `${leadRoot}/${lead.id}/meetings`,
      {
        scheduledAt: new Date().toISOString(),
        format: 'ONLINE',
        interestDetails: 'Quer automatizar o funil',
        identifiedNeed: 'Falta de visibilidade',
      },
      user.cookie,
    )
    const proposal = (
      await (
        await postJson(
          `${leadRoot}/${lead.id}/proposal`,
          { name: 'Proposta Jane' },
          user.cookie,
        )
      ).json()
    ).data.proposal

    await putJson(
      `${crm}/documents/${proposal.id}/content`,
      { content: sampleDocumentContent({ fields: true, pricing: true }) },
      user.cookie,
    )
    const sent = await postJson(
      `${crm}/documents/${proposal.id}/send`,
      { recipients: [{ name: 'Maria', channel: 'LINK' }] },
      user.cookie,
    )
    expect(sent.status).toBe(200)
    const url = (await sent.json()).data.recipients[0].url as string
    const token = url.split('/d/')[1]

    const context = await signedInContext(browser, user.cookie, {
      userAgent: HUMAN_USER_AGENT,
    })
    try {
      const page = await context.newPage()
      const res = await page.goto(`${BASE_URL}/d/${token}`, {
        waitUntil: 'load',
      })
      expect(res?.status()).toBe(200)
      await page
        .getByText('Proposta Jane')
        .first()
        .waitFor({ state: 'visible', timeout: 20_000 })
    } finally {
      await context.close()
    }

    await vi.waitFor(
      async () => {
        const doc = await (
          await getJson(`${crm}/documents/${proposal.id}`, user.cookie)
        ).json()
        expect(doc.data.status).toBe('VIEWED')
      },
      { timeout: 15_000, interval: 500 },
    )

    const after = await (
      await getJson(`${leadRoot}/${lead.id}`, user.cookie)
    ).json()
    expect(after.data.stage).toBe('PROPOSAL_SENT')
  }, 120_000)
})
