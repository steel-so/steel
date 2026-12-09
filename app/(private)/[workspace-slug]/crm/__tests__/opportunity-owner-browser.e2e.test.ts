import type { Browser } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchBrowser, signedInContext } from '@/src/__tests__/helpers/browser'
import {
  authenticatedOwner,
  createAuthenticatedUser,
  getJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import { prisma } from '@/src/lib/prisma'

let browser: Browser

beforeAll(async () => {
  browser = await launchBrowser()
}, 60_000)

afterAll(async () => {
  await browser?.close()
})

describe('Opportunity owner settings (browser)', () => {
  it('should configure the rule order and the rotation pool and keep them after reloading', async () => {
    const { user, workspace } = await authenticatedOwner()
    const ana = await createAuthenticatedUser({ name: 'Ana Vendas' })
    await prisma.membership.create({
      data: { userId: ana.id, workspaceId: workspace.id, role: 'MEMBER' },
    })

    const context = await signedInContext(browser, user.cookie)
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(30_000)
      await page.goto(
        `${BASE_URL}/${workspace.slug}/crm/settings/opportunities`,
        { waitUntil: 'load' },
      )

      await page.getByRole('switch', { name: /Carteira de clientes/ }).click()
      await page.getByRole('switch', { name: /Rodízio/ }).click()
      await page.getByRole('checkbox', { name: 'Ana Vendas' }).click()
      await page.getByRole('button', { name: 'Subir Rodízio' }).click()

      await page
        .locator('[data-slot="card"]', {
          hasText: 'Responsável das oportunidades',
        })
        .getByRole('button', { name: 'Salvar' })
        .click()
      await page.getByText('Configurações salvas').first().waitFor()

      const settings = await (
        await getJson(
          `/api/workspaces/${workspace.id}/crm/settings`,
          user.cookie,
        )
      ).json()
      expect(settings.data.opportunityOwnerStrategy).toEqual([
        'ROUND_ROBIN',
        'PORTFOLIO',
      ])
      expect(settings.data.opportunityOwnerPool).toEqual([ana.id])

      await page.reload({ waitUntil: 'load' })
      await page
        .getByRole('switch', { name: /1\. Rodízio/ })
        .waitFor({ state: 'visible' })
      expect(
        await page.getByRole('switch', { name: /2\. Carteira/ }).count(),
      ).toBe(1)
      expect(
        await page
          .getByRole('checkbox', { name: 'Ana Vendas' })
          .getAttribute('aria-checked'),
      ).toBe('true')
    } finally {
      await context.close()
    }
  }, 120_000)
})
