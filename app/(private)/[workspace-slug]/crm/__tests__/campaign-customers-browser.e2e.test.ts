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

describe('Campaigns for customers (browser)', () => {
  it('should pick the customers audience and keep it after saving', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/campaigns`
    const campaign = (
      await (await postJson(base, { name: 'Clientes' }, user.cookie)).json()
    ).data

    const context = await signedInContext(browser, user.cookie)
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(30_000)
      await page.goto(
        `${BASE_URL}/${workspace.slug}/crm/campaigns/${campaign.id}`,
        { waitUntil: 'load' },
      )

      await page.getByText('Público', { exact: true }).first().click()
      await page.getByRole('switch', { name: 'Falar com clientes' }).click()
      await page
        .getByRole('group', { name: 'Situação' })
        .getByText('Inativos', { exact: true })
        .click()
      await page.getByLabel('Contrato vence em até (dias)').fill('30')

      await page.getByRole('button', { name: /Salvar rascunho/ }).click()
      await page.waitForResponse(
        (res) =>
          res.request().method() === 'PATCH' &&
          res.url().includes(`/crm/campaigns/${campaign.id}`),
      )
    } finally {
      await context.close()
    }

    const saved = (
      await (await getJson(`${base}/${campaign.id}`, user.cookie)).json()
    ).data
    expect(saved.audience.customers).toMatchObject({
      statuses: ['INACTIVE'],
      contractExpiringInDays: 30,
    })
    expect(saved.purpose).toBe('RELATIONSHIP')
  }, 120_000)

  it('should apply a preset from the list and land on the draft', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/campaigns`

    const context = await signedInContext(browser, user.cookie)
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(30_000)
      await page.goto(`${BASE_URL}/${workspace.slug}/crm/campaigns`, {
        waitUntil: 'load',
      })

      await page
        .getByRole('button', { name: 'Campanhas para clientes' })
        .click()
      await page
        .getByRole('button', {
          name: 'Usar Recuperação de clientes inativos',
        })
        .click()
      await page.waitForURL(/\/crm\/campaigns\/[^/]+$/)
    } finally {
      await context.close()
    }

    const list = (await (await getJson(base, user.cookie)).json()).data as {
      name: string
      status: string
      purpose: string
    }[]
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({
      name: 'Recuperação de clientes inativos',
      status: 'DRAFT',
      purpose: 'RELATIONSHIP',
    })
  })
})
