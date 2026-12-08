import type { Browser, Page } from 'playwright-core'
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

async function workspaceWithCustomers() {
  const { user, workspace } = await authenticatedOwner()
  const api = `/api/workspaces/${workspace.id}/crm`
  const json = async (path: string, body: unknown) =>
    (await (await postJson(`${api}/${path}`, body, user.cookie)).json()).data

  const person = await json('people', {
    name: 'Marina Costa',
    emails: ['marina@acme.com'],
    phones: ['81 98888-0000'],
  })
  const company = await json('companies', { name: 'Acme Telecom' })
  const active = await json('customers/records', {
    personId: person.id,
    companyId: company.id,
    accountOwnerId: user.id,
  })
  await json(`customers/${active.id}/contracts`, {
    name: 'Internet 500MB',
    value: 120,
    billingType: 'MONTHLY',
    renewalDate: new Date(Date.now() + 20 * 86_400_000).toISOString(),
    autoRenew: true,
  })

  const other = await json('companies', { name: 'Globex Ltda' })
  const inactive = await json('customers/records', { companyId: other.id })
  await patchJson(
    `${api}/customers/${inactive.id}/status`,
    { status: 'INACTIVE', reason: 'Cancelou o plano' },
    user.cookie,
  )

  return { user, workspace, active, inactive }
}

describe('Clientes page (browser)', () => {
  it('should sit right beside Contatos in the Relacionamento tabs', async () => {
    const { user, workspace } = await workspaceWithCustomers()
    const base = `/${workspace.slug}/crm`

    await openAs(user.cookie, `${base}/people`, async (page) => {
      const contatos = page.locator(`a[href="${base}/people"]`).first()
      const clientes = page.locator(`a[href="${base}/customers"]`).first()
      const empresas = page.locator(`a[href="${base}/companies"]`).first()
      await clientes.waitFor({ state: 'visible' })

      const [a, b, c] = await Promise.all([
        contatos.boundingBox(),
        clientes.boundingBox(),
        empresas.boundingBox(),
      ])
      if (!a || !b || !c) throw new Error('A tab has no bounding box')
      expect(a.x).toBeLessThan(b.x)
      expect(b.x).toBeLessThan(c.x)

      await clientes.click()
      await page.waitForURL(`**${base}/customers`)
      await page
        .getByRole('columnheader', { name: 'Nome' })
        .waitFor({ state: 'visible' })
    })
  }, 120_000)

  it('should list customers in the shared table with the agreed columns', async () => {
    const { user, workspace } = await workspaceWithCustomers()

    await openAs(
      user.cookie,
      `/${workspace.slug}/crm/customers`,
      async (page) => {
        for (const header of [
          'Nome',
          'Telefone',
          'E-mail',
          'Empresa',
          'Status',
          'Produtos contratados',
          'Valor (MRR / total)',
          'Próximo vencimento',
          'Responsável',
          'Cliente desde',
        ]) {
          await page
            .getByRole('columnheader', { name: header })
            .waitFor({ state: 'visible' })
        }

        const row = page.getByRole('row', { name: /Marina Costa/ })
        await row.waitFor({ state: 'visible' })
        const text = await row.innerText()
        expect(text).toContain('marina@acme.com')
        expect(text).toContain('Acme Telecom')
        expect(text).toContain('Ativo')
        expect(text).toContain('Internet 500MB')
        expect(text).toContain('120,00')
        expect(text).toContain('E2E User')

        const inactive = page.getByRole('row', { name: /Globex Ltda/ })
        expect(await inactive.innerText()).toContain('Inativo')
      },
    )
  }, 120_000)

  it('should filter by status and show the counters', async () => {
    const { user, workspace } = await workspaceWithCustomers()

    await openAs(
      user.cookie,
      `/${workspace.slug}/crm/customers`,
      async (page) => {
        await page
          .getByRole('row', { name: /Marina Costa/ })
          .waitFor({ state: 'visible' })
        const group = page.getByRole('group', { name: 'Status do cliente' })
        expect(await group.innerText()).toMatch(/Todos\s*2/)
        expect(await group.innerText()).toMatch(/Ativos\s*1/)
        expect(await group.innerText()).toMatch(/Inativos\s*1/)

        await group.getByRole('button', { name: /Inativos/ }).click()
        await page
          .getByRole('row', { name: /Globex Ltda/ })
          .waitFor({ state: 'visible' })
        expect(
          await page.getByRole('row', { name: /Marina Costa/ }).count(),
        ).toBe(0)
      },
    )
  }, 120_000)

  it('should open the quick-look sheet and the full detail page', async () => {
    const { user, workspace, active } = await workspaceWithCustomers()

    await openAs(
      user.cookie,
      `/${workspace.slug}/crm/customers`,
      async (page) => {
        await page.getByRole('row', { name: /Marina Costa/ }).click()
        await page.getByText('Detalhe do cliente').waitFor({ state: 'visible' })
        const dialog = page.getByRole('dialog')
        const text = await dialog.innerText()
        expect(text).toContain('Marina Costa')
        expect(text).toContain('Acme Telecom')
        expect(text).toContain('Internet 500MB')
        await dialog
          .getByRole('button', { name: 'Inativar cliente' })
          .waitFor({ state: 'visible' })

        await dialog.getByRole('link', { name: 'Ver detalhes' }).click()
        await page.waitForURL(`**/crm/customers/${active.id}`)
        await page
          .getByRole('heading', { name: 'Marina Costa' })
          .first()
          .waitFor({ state: 'visible' })
        await page.getByRole('button', { name: /Contratos/ }).click()
        await page.getByText('Internet 500MB').first().waitFor({
          state: 'visible',
        })
      },
    )
  }, 120_000)

  it('should inactivate a customer from the sheet with a reason', async () => {
    const { user, workspace } = await workspaceWithCustomers()

    await openAs(
      user.cookie,
      `/${workspace.slug}/crm/customers`,
      async (page) => {
        await page.getByRole('row', { name: /Marina Costa/ }).click()
        await page
          .getByRole('dialog')
          .getByRole('button', { name: 'Inativar cliente' })
          .click()
        await page.getByLabel('Motivo').fill('Mudou de operadora')
        await page
          .getByRole('button', { name: 'Inativar', exact: true })
          .click()

        const group = page.getByRole('group', { name: 'Status do cliente' })
        await page.waitForFunction(() =>
          /Inativos\s*2/.test(
            document.querySelector('[aria-label="Status do cliente"]')
              ?.textContent ?? '',
          ),
        )
        await page.keyboard.press('Escape')
        await page.getByRole('dialog').waitFor({ state: 'detached' })
        expect(await group.innerText()).toMatch(/Ativos\s*0/)
      },
    )
  }, 120_000)
})
