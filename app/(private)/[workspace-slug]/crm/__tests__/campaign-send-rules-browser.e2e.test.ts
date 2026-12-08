import type { Browser } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchBrowser, signedInContext } from '@/src/__tests__/helpers/browser'
import {
  authenticatedOwner,
  getJson,
  patchJson,
  postJson,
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

describe('Campaign send rules (browser)', () => {
  it('should change the send rules in the wizard and keep them after saving', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/campaigns`
    const product = await prisma.crmProduct.create({
      data: {
        workspaceId: workspace.id,
        name: 'Plano Pro',
        createdById: user.id,
      },
    })
    const nurture = (
      await (await postJson(base, { name: 'Nutrição' }, user.cookie)).json()
    ).data
    await patchJson(
      `${base}/${nurture.id}`,
      { purpose: 'RELATIONSHIP' },
      user.cookie,
    )
    const campaign = (
      await (await postJson(base, { name: 'Oferta' }, user.cookie)).json()
    ).data

    const context = await signedInContext(browser, user.cookie)
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(30_000)
      await page.goto(
        `${BASE_URL}/${workspace.slug}/crm/campaigns/${campaign.id}`,
        {
          waitUntil: 'load',
        },
      )

      await page.getByText('Revisar e enviar').first().click()
      await page.getByText('Regras de envio').click()

      await page.getByLabel('Produto da campanha').click()
      await page.getByRole('option', { name: 'Plano Pro' }).click()

      await page
        .getByLabel('Máximo de tentativas por contato (30 dias)')
        .fill('3')

      await page.getByRole('switch', { name: /Parar quando responder/ }).click()

      await page
        .getByLabel('Quem não responder vai para a campanha de relacionamento')
        .click()
      await page.getByRole('option', { name: 'Nutrição' }).click()
      await page.getByLabel('Dias sem resposta').fill('10')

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
    expect(saved).toMatchObject({
      productId: product.id,
      maxAttemptsPerLead: 3,
      stopOnReply: false,
      fallbackCampaignId: nurture.id,
      fallbackAfterDays: 10,
    })
  })

  it('should hide the first-channel choice until both channels are on', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/campaigns`
    const campaign = (
      await (await postJson(base, { name: 'Só e-mail' }, user.cookie)).json()
    ).data

    const context = await signedInContext(browser, user.cookie)
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(30_000)
      await page.goto(
        `${BASE_URL}/${workspace.slug}/crm/campaigns/${campaign.id}`,
        {
          waitUntil: 'load',
        },
      )
      await page.getByText('Revisar e enviar').first().click()
      await page.getByText('Regras de envio').click()

      await page.getByLabel('Tipo de campanha').waitFor({ state: 'visible' })
      expect(await page.getByLabel('Canal que sai primeiro').count()).toBe(0)
    } finally {
      await context.close()
    }
  })
})
