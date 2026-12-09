import type { Browser, Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchBrowser, signedInContext } from '@/src/__tests__/helpers/browser'
import {
  authenticatedOwner,
  getJson,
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

async function workspaceWithLead() {
  const { user, workspace } = await authenticatedOwner()
  const base = `/api/workspaces/${workspace.id}/crm`
  const pipeline = await (
    await postJson(`${base}/pipelines`, { name: 'Vendas' }, user.cookie)
  ).json()
  const pipelineId: string = pipeline.data.id
  const stage = async (name: string, category: 'OPEN' | 'LOST') =>
    (
      await (
        await postJson(
          `${base}/pipelines/${pipelineId}/stages`,
          { name, category },
          user.cookie,
        )
      ).json()
    ).data.id as string
  const openId = await stage('Prospecção', 'OPEN')
  const lostId = await stage('Perdido', 'LOST')
  const lead = (
    await (
      await postJson(
        `${base}/leads`,
        {
          name: 'Jane Doe',
          emails: ['jane@acme.com'],
          source: 'Indicação',
          company: 'Acme',
        },
        user.cookie,
      )
    ).json()
  ).data as { id: string }
  const product = (
    await (
      await postJson(
        `${base}/products`,
        { name: 'Internet 500', unitPrice: 199 },
        user.cookie,
      )
    ).json()
  ).data as { id: string }
  return { user, workspace, base, pipelineId, openId, lostId, lead, product }
}

describe('Lead opportunities (browser)', () => {
  it('should create an opportunity from the lead page and list it with its product', async () => {
    const { user, workspace, base, lead, product } = await workspaceWithLead()

    await openAs(
      user.cookie,
      `/${workspace.slug}/crm/leads/${lead.id}`,
      async (page) => {
        await page
          .getByRole('heading', { name: 'Jane Doe' })
          .first()
          .waitFor({ state: 'visible' })

        await page
          .getByRole('button', { name: 'Nova oportunidade' })
          .first()
          .click()
        const dialog = page.getByRole('dialog')
        await dialog.getByLabel('Nome').fill('Internet para a matriz')
        await dialog
          .getByLabel('Produto')
          .selectOption({ label: 'Internet 500' })
        await dialog.getByRole('button', { name: 'Criar oportunidade' }).click()
        await dialog.waitFor({ state: 'hidden' })

        await page.getByRole('button', { name: /^Oportunidades \d+$/ }).click()
        await page
          .getByText('Internet para a matriz')
          .first()
          .waitFor({ state: 'visible' })
        await page
          .getByText('Internet 500', { exact: false })
          .first()
          .waitFor({ state: 'visible' })
      },
    )

    const listed = await (
      await getJson(`${base}/opportunities?leadId=${lead.id}`, user.cookie)
    ).json()
    expect(listed.data).toHaveLength(1)
    expect(listed.data[0]).toMatchObject({
      name: 'Internet para a matriz',
      leadId: lead.id,
      productId: product.id,
    })
  }, 120_000)

  it('should ask before creating a second open opportunity for the same product', async () => {
    const { user, workspace, base, lead, product, pipelineId, openId } =
      await workspaceWithLead()
    await postJson(
      `${base}/opportunities`,
      {
        name: 'Primeira',
        pipelineId,
        stageId: openId,
        leadId: lead.id,
        productId: product.id,
      },
      user.cookie,
    )

    await openAs(
      user.cookie,
      `/${workspace.slug}/crm/leads/${lead.id}`,
      async (page) => {
        await page
          .getByRole('button', { name: 'Nova oportunidade' })
          .first()
          .click()
        const dialog = page.getByRole('dialog')
        await dialog.getByLabel('Nome').fill('Segunda')
        await dialog
          .getByLabel('Produto')
          .selectOption({ label: 'Internet 500' })
        await dialog.getByRole('button', { name: 'Criar oportunidade' }).click()

        await dialog.getByRole('alert').waitFor({ state: 'visible' })
        await dialog.getByRole('button', { name: 'Criar mesmo assim' }).click()
        await dialog.waitFor({ state: 'hidden' })
      },
    )

    const listed = await (
      await getJson(`${base}/opportunities?leadId=${lead.id}`, user.cookie)
    ).json()
    expect(listed.data).toHaveLength(2)
  }, 120_000)

  it('should reopen a lost opportunity from the lead page', async () => {
    const { user, workspace, base, lead, pipelineId, openId, lostId } =
      await workspaceWithLead()
    const created = await (
      await postJson(
        `${base}/opportunities`,
        { name: 'Perdida', pipelineId, stageId: openId, leadId: lead.id },
        user.cookie,
      )
    ).json()
    const lost = await patchJson(
      `${base}/opportunities/${created.data.id}`,
      { stageId: lostId, lossReason: 'NO_BUDGET' },
      user.cookie,
    )
    expect(lost.status).toBe(200)

    await openAs(
      user.cookie,
      `/${workspace.slug}/crm/leads/${lead.id}`,
      async (page) => {
        await page.getByRole('button', { name: /^Oportunidades \d+$/ }).click()
        await page
          .getByText('Falta de orçamento', { exact: false })
          .first()
          .waitFor({ state: 'visible' })

        await page.getByRole('button', { name: 'Reabrir Perdida' }).click()
        const dialog = page.getByRole('dialog')
        await dialog
          .getByLabel('Motivo da reabertura')
          .fill('Orçamento aprovado pelo cliente')
        await dialog
          .getByRole('button', { name: 'Reabrir', exact: true })
          .click()
        await dialog.waitFor({ state: 'hidden' })

        await page
          .getByText('Prospecção', { exact: false })
          .first()
          .waitFor({ state: 'visible' })
        expect(
          await page.getByRole('button', { name: 'Reabrir Perdida' }).count(),
        ).toBe(0)
      },
    )

    const reopened = await (
      await getJson(`${base}/opportunities/${created.data.id}`, user.cookie)
    ).json()
    expect(reopened.data.stageId).toBe(openId)
    expect(reopened.data.lossReason).toBeNull()

    const history = await (
      await getJson(
        `${base}/opportunities/${created.data.id}/reopenings`,
        user.cookie,
      )
    ).json()
    expect(history.data).toHaveLength(1)
    expect(history.data[0]).toMatchObject({
      reason: 'Orçamento aprovado pelo cliente',
      previousLossReason: 'NO_BUDGET',
    })
  }, 120_000)

  it('should ask for the loss reason when moving a deal to a lost stage in the table', async () => {
    const { user, workspace, base, lead, pipelineId, openId, lostId } =
      await workspaceWithLead()
    const created = await (
      await postJson(
        `${base}/opportunities`,
        { name: 'Vai perder', pipelineId, stageId: openId, leadId: lead.id },
        user.cookie,
      )
    ).json()

    await openAs(
      user.cookie,
      `/${workspace.slug}/crm/opportunities`,
      async (page) => {
        const row = page.getByRole('row', { name: /Vai perder/ })
        await row.waitFor({ state: 'visible' })
        await row.getByText('Vai perder').click()
        const panel = page.getByRole('dialog', { name: /oportunidade/i })
        await panel.waitFor({ state: 'visible' })
        await panel
          .getByRole('combobox')
          .filter({ hasText: 'Prospecção' })
          .click()
        await page.getByRole('option', { name: 'Perdido' }).click()
        await panel.getByRole('button', { name: 'Salvar' }).click()

        const dialog = page.getByRole('dialog', {
          name: 'Motivo da perda',
        })
        await dialog.getByText('Motivo da perda').first().waitFor({
          state: 'visible',
        })
        await dialog.getByLabel('Motivo').selectOption({ label: 'Preço' })
        await dialog.getByRole('button', { name: 'Confirmar perda' }).click()
        await dialog.waitFor({ state: 'hidden' })
      },
    )

    const after = await (
      await getJson(`${base}/opportunities/${created.data.id}`, user.cookie)
    ).json()
    expect(after.data.stageId).toBe(lostId)
    expect(after.data.lossReason).toBe('PRICE')
  }, 120_000)
})
