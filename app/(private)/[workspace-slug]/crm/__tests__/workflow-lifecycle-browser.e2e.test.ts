import type { Browser } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchBrowser, signedInContext } from '@/src/__tests__/helpers/browser'
import {
  authenticatedOwner,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

let browser: Browser

beforeAll(async () => {
  browser = await launchBrowser()
}, 60_000)

afterAll(async () => {
  await browser?.close()
})

describe('Automation lifecycle (browser)', () => {
  it('should show the versions and pause an active automation', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/workflows`
    const created = (
      await (
        await postJson(base, { name: 'Encerrar leads' }, user.cookie)
      ).json()
    ).data
    await patchJson(
      `${base}/${created.id}/draft`,
      {
        definition: {
          trigger: {
            id: 'trigger',
            position: { x: 0, y: 0 },
            data: { type: 'launch-manually', inputs: [] },
          },
          nodes: [
            {
              id: 'n1',
              position: { x: 200, y: 0 },
              data: { type: 'end-automation', outcome: 'Concluída' },
            },
          ],
          edges: [{ id: 'e1', source: 'trigger', target: 'n1' }],
        },
      },
      user.cookie,
    )
    await postJson(
      `${base}/${created.id}/activate`,
      { changeNote: 'Inicial' },
      user.cookie,
    )

    const context = await signedInContext(browser, user.cookie)
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(30_000)
      await page.goto(
        `${BASE_URL}/${workspace.slug}/crm/workflows/${created.id}`,
        { waitUntil: 'load' },
      )
      await page.getByText('Ativo').first().waitFor()

      await page
        .getByRole('button', { name: 'Mais ações da automação' })
        .click()
      await page.getByRole('menuitem', { name: 'Versões' }).click()
      await page.getByText('Inicial').first().waitFor()
      await page.keyboard.press('Escape')

      await page
        .getByRole('button', { name: 'Mais ações da automação' })
        .click()
      await page
        .getByRole('menuitem', { name: 'Pausar (as em andamento continuam)' })
        .click()
      await page.getByText('Pausado').first().waitFor()
      expect(await page.getByText('Pausado').first().isVisible()).toBe(true)
    } finally {
      await context.close()
    }
  })
})
