import type { Browser } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchBrowser, signedInContext } from '@/src/__tests__/helpers/browser'
import {
  authenticatedOwner,
  getJson,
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

async function seed() {
  const { user, workspace } = await authenticatedOwner()
  const api = `/api/workspaces/${workspace.id}/crm`
  const json = async (path: string, body: unknown) =>
    (await (await postJson(`${api}/${path}`, body, user.cookie)).json()).data

  const pipeline = await json('pipelines', { name: 'Vendas' })
  await json(`pipelines/${pipeline.id}/stages`, { name: 'Negociação' })
  const company = await json('companies', { name: 'Acme Telecom' })
  const customer = await json('customers/records', {
    companyId: company.id,
    accountOwnerId: user.id,
  })
  const internet = await json('products', {
    name: 'Internet 500MB',
    unitPrice: 120,
    billingType: 'MONTHLY',
  })
  const backup = await json('products', {
    name: 'Backup em nuvem',
    unitPrice: 90,
    billingType: 'MONTHLY',
  })
  await json(`customers/${customer.id}/contracts`, {
    name: 'Internet 500MB',
    productId: internet.id,
    value: 120,
    billingType: 'MONTHLY',
    endDate: new Date(Date.now() + 20 * 86_400_000).toISOString(),
    renewalDate: new Date(Date.now() + 20 * 86_400_000).toISOString(),
  })
  await json(`products/${internet.id}/relations`, {
    relatedProductId: backup.id,
    relation: 'COMPLEMENT',
  })
  return { user, workspace, customer, api }
}

describe('Customer growth (browser)', () => {
  it('should create an expansion opportunity from the customer page', async () => {
    const { user, workspace, customer, api } = await seed()

    const context = await signedInContext(browser, user.cookie)
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(30_000)
      await page.goto(
        `${BASE_URL}/${workspace.slug}/crm/customers/${customer.id}`,
        { waitUntil: 'load' },
      )

      await page.getByText('Oportunidades de expansão').first().waitFor()
      await page.getByText('Backup em nuvem').first().waitFor()
      await Promise.all([
        page.waitForResponse(
          (res) =>
            res.request().method() === 'POST' &&
            res.url().includes(`/customers/${customer.id}/opportunities`),
        ),
        page
          .getByRole('button', { name: 'Criar oportunidade' })
          .first()
          .click(),
      ])
    } finally {
      await context.close()
    }

    const list = (
      await (
        await getJson(
          `${api}/customers/${customer.id}/opportunities`,
          user.cookie,
        )
      ).json()
    ).data
    expect(list.items).toHaveLength(1)
    expect(list.items[0]).toMatchObject({
      kind: 'CROSS_SELL',
      productName: 'Backup em nuvem',
      amount: 90,
    })
  }, 120_000)

  it('should show the renewals board with the contract and its bucket', async () => {
    const { user, workspace } = await seed()

    const context = await signedInContext(browser, user.cookie)
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(30_000)
      await page.goto(`${BASE_URL}/${workspace.slug}/crm/customers/renewals`, {
        waitUntil: 'load',
      })

      await page.getByText('Taxa de renovação').first().waitFor()
      await page.getByText('Internet 500MB').first().waitFor()
      expect(await page.getByTestId('bucket-D0_30').count()).toBe(1)
    } finally {
      await context.close()
    }
  }, 120_000)
})
