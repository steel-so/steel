import type { Browser } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchBrowser, signedInContext } from '@/src/__tests__/helpers/browser'
import { authenticatedOwner } from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import { prisma } from '@/src/lib/prisma'

let browser: Browser

beforeAll(async () => {
  browser = await launchBrowser()
}, 60_000)

afterAll(async () => {
  await browser?.close()
})

describe('CRM > Relatórios (browser)', () => {
  it('should open the campaigns report, apply a filter and download a CSV', async () => {
    const { user, workspace } = await authenticatedOwner()
    await prisma.crmCampaign.create({
      data: {
        workspaceId: workspace.id,
        createdById: user.id,
        name: 'Campanha do Navegador',
        slug: 'campanha-do-navegador',
        status: 'COMPLETED',
        startAt: new Date(),
        emailEnabled: true,
        whatsappEnabled: false,
      },
    })

    const context = await signedInContext(browser, user.cookie)
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(30_000)
      await page.goto(`${BASE_URL}/${workspace.slug}/crm/reports`, {
        waitUntil: 'load',
      })

      await page
        .getByRole('region', { name: 'Relatórios padrão' })
        .getByRole('link', { name: 'Campanhas' })
        .click()
      await page.waitForURL(/\/crm\/reports\/standard\/campaigns/)
      const table = page.getByRole('table', { name: 'Campanhas' })
      await table.getByText('Campanha do Navegador').waitFor()
      expect(
        await page
          .getByRole('link', { name: 'Abrir painel' })
          .getAttribute('href'),
      ).toBe(`/${workspace.slug}/crm/dashboards`)

      await page.getByLabel('Filtrar por Canal').click()
      await page.locator('label', { hasText: /^WhatsApp$/ }).click()
      await page.waitForURL(/channels=WHATSAPP/)
      await table.getByText('Campanha do Navegador').waitFor({
        state: 'detached',
      })

      await page.locator('label', { hasText: /^WhatsApp$/ }).click()
      await page.keyboard.press('Escape')
      await table.getByText('Campanha do Navegador').waitFor()

      await page.getByRole('button', { name: 'Exportar' }).click()
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('menuitem', { name: 'CSV (.csv)' }).click(),
      ])
      expect(download.suggestedFilename()).toMatch(/\.csv$/)
    } finally {
      await context.close()
    }
  }, 120_000)
})
