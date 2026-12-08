import type { Browser } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  isInsideApp,
  launchBrowser,
  signedInContext,
  trackExtraPages,
} from '@/src/__tests__/helpers/browser'
import { authenticatedOwner, postJson } from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import { prisma } from '@/src/lib/prisma'

/**
 * The "Ligar" and "WhatsApp" buttons of the lead panel must keep the user in
 * the platform: the chat opens the inbox, the call never opens a tel: link, a
 * popup or another site.
 */

let browser: Browser

beforeAll(async () => {
  browser = await launchBrowser()
}, 60_000)

afterAll(async () => {
  await browser?.close()
})

async function seedLeadWithWhatsApp() {
  const { user, workspace } = await authenticatedOwner()
  await prisma.whatsAppConnection.create({
    data: {
      workspaceId: workspace.id,
      provider: 'META',
      status: 'CONNECTED',
      label: 'Linha principal',
      phoneNumber: '5511900000001',
      metaPhoneNumberId: `pn-${Date.now()}`,
      createdById: user.id,
    },
  })
  const res = await postJson(
    `/api/workspaces/${workspace.id}/crm/leads`,
    { name: 'Jane Doe', phones: ['+5511988887777'], source: 'Google Ads' },
    user.cookie,
  )
  expect(res.status).toBe(201)
  const lead = (await res.json()).data as { id: string }
  return { user, workspace, lead }
}

describe('lead panel contact buttons (Chromium)', () => {
  it('opens the WhatsApp conversation inside the platform', async () => {
    const { user, workspace, lead } = await seedLeadWithWhatsApp()
    const context = await signedInContext(browser, user.cookie)
    try {
      const page = await context.newPage()
      const popups = trackExtraPages(context)
      await page.goto(
        `${BASE_URL}/${workspace.slug}/crm/leads?selected=${lead.id}`,
        { waitUntil: 'load' },
      )

      const whatsapp = page.getByRole('button', { name: /WhatsApp/ }).first()
      await whatsapp.waitFor({ state: 'visible', timeout: 30_000 })
      await whatsapp.click()

      await page.waitForURL(new RegExp(`/${workspace.slug}/zap\\?conversa=`), {
        timeout: 30_000,
      })
      expect(isInsideApp(page.url())).toBe(true)
      expect(popups).toEqual([])
      expect(
        await page.locator('a[href*="wa.me"], a[href^="tel:"]').count(),
      ).toBe(0)

      const conversations = await prisma.whatsAppConversation.count({
        where: { workspaceId: workspace.id },
      })
      expect(conversations).toBe(1)
      const attempts = await prisma.crmLeadContactAttempt.findMany({
        where: { leadId: lead.id },
      })
      expect(attempts.map((a) => a.channel)).toEqual(['WHATSAPP'])
    } finally {
      await context.close()
    }
  }, 120_000)

  it('keeps the call inside the platform: no tel: link, popup or navigation', async () => {
    const { user, workspace, lead } = await seedLeadWithWhatsApp()
    const context = await signedInContext(browser, user.cookie)
    try {
      const page = await context.newPage()
      const popups = trackExtraPages(context)
      const requested: string[] = []
      page.on('request', (request) => requested.push(request.url()))
      const start = `${BASE_URL}/${workspace.slug}/crm/leads?selected=${lead.id}`
      await page.goto(start, { waitUntil: 'load' })

      const call = page.getByRole('button', { name: /Ligar/ }).first()
      await call.waitFor({ state: 'visible', timeout: 30_000 })
      await call.click()

      // No softphone is configured for the test user: the platform explains it
      // instead of handing the number to the operating system.
      await page
        .getByText('Configure seu ramal e device no perfil para ligar')
        .first()
        .waitFor({ state: 'visible', timeout: 15_000 })
      expect(page.url()).toBe(start)
      expect(popups).toEqual([])
      expect(
        requested.some((url) => /wa\.me|whatsapp\.com|^tel:/.test(url)),
      ).toBe(false)
      expect(await page.locator('a[href^="tel:"]').count()).toBe(0)
    } finally {
      await context.close()
    }
  }, 120_000)
})
