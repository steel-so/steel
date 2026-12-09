import { type Browser, chromium } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { authenticatedOwner, getJson } from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

/**
 * CRM > Configurações > Lista de bloqueio in a real Chromium: an admin blocks
 * an address through the dialog, sees it in the table, and unblocks it with a
 * reason that stays in the history.
 */

function sessionCookie(setCookie: string) {
  const [pair] = setCookie.split(';')
  const at = pair.indexOf('=')
  return { name: pair.slice(0, at), value: pair.slice(at + 1) }
}

describe('communication blocklist screen (Chromium)', () => {
  let browser: Browser

  beforeAll(async () => {
    browser = await chromium.launch()
  }, 60_000)

  afterAll(async () => {
    await browser?.close()
  })

  it('should block an address, list it and unblock it with a reason', async () => {
    const { user, workspace } = await authenticatedOwner()
    const context = await browser.newContext()
    try {
      await context.addCookies([
        { ...sessionCookie(user.cookie), url: BASE_URL },
        { name: 'nx_cookie_consent', value: 'rejected', url: BASE_URL },
      ])
      const page = await context.newPage()
      await page.goto(
        `${BASE_URL}/${workspace.slug}/crm/settings/communication-block`,
        { waitUntil: 'load' },
      )

      await page
        .getByText('Nenhum contato na lista de bloqueio')
        .waitFor({ state: 'visible', timeout: 30_000 })

      await page.getByRole('button', { name: /Bloquear contato/ }).click()
      await page.getByLabel('Valor a bloquear').fill('Fulano@Empresa.com')
      await page.getByRole('combobox', { name: 'Motivo do bloqueio' }).click()
      await page.getByRole('option', { name: 'Pedido jurídico' }).click()
      await page.getByRole('button', { name: 'Bloquear', exact: true }).click()

      const row = page.getByTestId('block-row')
      await row.first().waitFor({ state: 'visible', timeout: 20_000 })
      expect(await row.count()).toBe(1)
      expect(await row.first().textContent()).toContain('fulano@empresa.com')
      expect(await row.first().textContent()).toContain('Pedido jurídico')

      const listed = await getJson(
        `/api/workspaces/${workspace.id}/crm/communication-blocks`,
        user.cookie,
      )
      expect((await listed.json()).data.total).toBe(1)

      await page
        .getByRole('button', { name: 'Desbloquear fulano@empresa.com' })
        .click()
      const confirm = page.getByRole('button', {
        name: 'Confirmar desbloqueio',
      })
      expect(await confirm.isDisabled()).toBe(true)
      await page
        .getByLabel('Motivo do desbloqueio')
        .fill('Cliente pediu para voltar')
      await confirm.click()

      await page
        .getByText('Nenhum contato na lista de bloqueio')
        .waitFor({ state: 'visible', timeout: 20_000 })

      const history = await getJson(
        `/api/workspaces/${workspace.id}/crm/communication-blocks?includeRemoved=true`,
        user.cookie,
      )
      const body = await history.json()
      expect(body.data.total).toBe(1)
      expect(body.data.items[0].removedReason).toBe('Cliente pediu para voltar')
    } finally {
      await context.close()
    }
  }, 120_000)
})
