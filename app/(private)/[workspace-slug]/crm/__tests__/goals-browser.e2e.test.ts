import type { Browser, Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchBrowser, signedInContext } from '@/src/__tests__/helpers/browser'
import { authenticatedOwner, postJson } from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import { prisma } from '@/src/lib/prisma'

let browser: Browser

beforeAll(async () => {
  browser = await launchBrowser()
}, 60_000)

afterAll(async () => {
  await browser?.close()
})

async function openAs<T>(
  cookie: string,
  path: string,
  run: (page: Page) => Promise<T>,
): Promise<T> {
  const context = await signedInContext(browser, cookie)
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(30_000)
    await page.goto(`${BASE_URL}${path}`, { waitUntil: 'load' })
    return await run(page)
  } finally {
    await context.close()
  }
}

describe('CRM goals page (browser)', () => {
  it('should create a goal and show its progress from real leads', async () => {
    const { user, workspace } = await authenticatedOwner()
    for (const name of ['LeadA', 'LeadB']) {
      const res = await postJson(
        `/api/workspaces/${workspace.id}/crm/leads`,
        { name, source: 'Indicação', emails: [`${name}@acme.com`] },
        user.cookie,
      )
      expect(res.status).toBe(201)
    }
    await prisma.crmLead.updateMany({
      where: { workspaceId: workspace.id },
      data: { ownerId: user.id },
    })

    await openAs(user.cookie, `/${workspace.slug}/crm/goals`, async (page) => {
      await page.getByText(/Você ainda não tem metas/).waitFor()
      await page.getByRole('button', { name: 'Nova meta' }).click()

      await page.getByLabel('Tipo de meta').click()
      await page.getByRole('option', { name: 'Leads captados' }).click()
      await page.getByLabel('Periodicidade').click()
      await page.getByRole('option', { name: 'Anual' }).click()
      await page.getByLabel('Valor da meta').fill('4')
      await page.getByRole('button', { name: 'Criar meta' }).click()

      const card = page.getByRole('article', { name: 'Meta Leads captados' })
      await card.waitFor()
      expect(await card.getByText('50%').isVisible()).toBe(true)
      const bar = card.getByRole('progressbar')
      expect(await bar.getAttribute('aria-valuenow')).toBe('50')
    })
  })

  it('should open the ranking and the empty history tabs', async () => {
    const { user, workspace } = await authenticatedOwner()

    await openAs(user.cookie, `/${workspace.slug}/crm/goals`, async (page) => {
      await page.getByRole('tab', { name: 'Ranking' }).click()
      await page.getByRole('region', { name: 'Ranking' }).waitFor()
      await page.getByRole('tab', { name: 'Histórico' }).click()
      await page.getByText(/Nenhum período fechado ainda/).waitFor()
    })
  })
})
