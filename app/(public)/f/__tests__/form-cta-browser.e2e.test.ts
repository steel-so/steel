import type { Browser } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchBrowser, signedInContext } from '@/src/__tests__/helpers/browser'
import {
  authenticatedOwner,
  getJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

/**
 * A public form is a "learn more" call to action: submitting it fires the
 * lead-funnel trigger behind the scenes. In a real browser the visitor must
 * still land on the success message and the lead must exist in the CRM.
 */
describe('public form CTA (Chromium)', () => {
  let browser: Browser

  beforeAll(async () => {
    browser = await launchBrowser()
  }, 60_000)

  afterAll(async () => {
    await browser?.close()
  })

  it('should submit the form, show the success message and create the lead', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await (
      await postJson(
        `/api/workspaces/${workspace.id}/crm/forms`,
        {
          name: 'Quero saber mais',
          action: 'LEAD',
          successMessage: 'Recebemos seu interesse!',
          fields: [
            {
              key: 'nome',
              label: 'Nome',
              type: 'text',
              required: true,
              mapping: { target: 'lead', attribute: 'name' },
            },
            {
              key: 'email',
              label: 'E-mail',
              type: 'email',
              required: true,
              mapping: { target: 'lead', attribute: 'email' },
            },
          ],
        },
        user.cookie,
      )
    ).json()
    await postJson(
      `/api/workspaces/${workspace.id}/crm/forms/${created.data.id}/publish`,
      {},
      user.cookie,
    )

    const context = await signedInContext(browser, user.cookie)
    try {
      const page = await context.newPage()
      await page.goto(`${BASE_URL}/f/${created.data.publicToken}`, {
        waitUntil: 'load',
      })

      await page.getByLabel(/^Nome/).fill('Marina Souza')
      await page.getByLabel(/^E-mail/).fill('marina.cta@empresa.com.br')
      const submitted = page.waitForResponse(
        (response) =>
          response.url().includes('/submit') &&
          response.request().method() === 'POST',
      )
      await page.getByRole('button', { name: 'Enviar' }).click()

      expect((await submitted).status()).toBe(201)
      await page
        .getByText('Recebemos seu interesse!')
        .waitFor({ state: 'visible', timeout: 20_000 })
    } finally {
      await context.close()
    }

    const leads = await getJson(
      `/api/workspaces/${workspace.id}/crm/leads`,
      user.cookie,
    )
    expect(JSON.stringify((await leads.json()).data)).toContain(
      'marina.cta@empresa.com.br',
    )
  }, 90_000)
})
