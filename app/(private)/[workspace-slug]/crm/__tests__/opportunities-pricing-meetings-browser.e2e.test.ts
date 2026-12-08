import type { Browser, Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchBrowser, signedInContext } from '@/src/__tests__/helpers/browser'
import { authenticatedOwner, postJson } from '@/src/__tests__/helpers/e2e'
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

const crm = (workspaceId: string) => `/api/workspaces/${workspaceId}/crm`

/** Local `datetime-local` value, `days` ahead at 14:00. */
function inputValueInDays(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T14:00`
}

async function workspaceWithOpportunity() {
  const { user, workspace } = await authenticatedOwner()
  const post = async (path: string, body: Record<string, unknown>) =>
    (
      await (
        await postJson(`${crm(workspace.id)}${path}`, body, user.cookie)
      ).json()
    ).data as { id: string }

  await post('/products', {
    name: 'Plano Pro',
    kind: 'PLAN',
    billingType: 'MONTHLY',
    unitPrice: 199,
  })
  const pipeline = await post('/pipelines', { name: 'Vendas' })
  const stage = await post(`/pipelines/${pipeline.id}/stages`, {
    name: 'Demonstração',
  })
  const opportunity = await post('/opportunities', {
    name: 'Contrato Acme',
    pipelineId: pipeline.id,
    stageId: stage.id,
    amount: 5000,
  })
  return { user, workspace, opportunity }
}

describe('Opportunity record: pricing, demos and follow-ups (browser)', () => {
  it('should add a plan line item and show the monthly recurrence', async () => {
    const { user, workspace, opportunity } = await workspaceWithOpportunity()

    await openAs(
      user.cookie,
      `/${workspace.slug}/crm/opportunities?record=${opportunity.id}`,
      async (page) => {
        await page
          .getByRole('button', { name: 'Vincular' })
          .waitFor({ state: 'visible' })
        await page.getByRole('button', { name: 'Vincular' }).click()

        await page.getByText('Plano · R$').first().waitFor({ state: 'visible' })
        await page.getByRole('checkbox', { name: 'Plano Pro' }).check()
        await page
          .getByRole('button', { name: 'Adicionar 1 selecionado' })
          .click()

        await page.getByText('Recorrência mensal').waitFor({ state: 'visible' })
        const body = await page.locator('body').innerText()
        expect(body).toContain('/mês')
        expect(body).toMatch(/R\$\s?199,00/)
      },
    )
  }, 120_000)

  it('should schedule a demo and list it on the opportunity', async () => {
    const { user, workspace, opportunity } = await workspaceWithOpportunity()

    await openAs(
      user.cookie,
      `/${workspace.slug}/crm/opportunities?record=${opportunity.id}`,
      async (page) => {
        await page
          .getByLabel('Data e hora da demonstração')
          .waitFor({ state: 'visible' })
        await page
          .getByLabel('Data e hora da demonstração')
          .fill(inputValueInDays(7))
        await page
          .getByLabel('Link ou endereço da demonstração')
          .fill('https://meet.example.com/demo')
        await page.getByRole('button', { name: 'Agendar demonstração' }).click()

        await page
          .getByText('Demonstração: Contrato Acme')
          .waitFor({ state: 'visible' })
        const section = page.getByTestId('demo-meetings-section')
        expect(await section.innerText()).toContain('Agendada')
        expect(await section.innerText()).toContain('meet.example.com')
      },
    )
  }, 120_000)

  it('should schedule a follow-up with the "Amanhã" preset', async () => {
    const { user, workspace, opportunity } = await workspaceWithOpportunity()

    await openAs(
      user.cookie,
      `/${workspace.slug}/crm/opportunities?record=${opportunity.id}`,
      async (page) => {
        await page
          .getByLabel('Título do follow-up')
          .waitFor({ state: 'visible' })
        await page.getByLabel('Título do follow-up').fill('Retomar proposta')
        await page.getByRole('button', { name: 'Amanhã' }).click()

        const section = page.getByTestId('follow-ups-section')
        await section
          .getByText('Retomar proposta')
          .waitFor({ state: 'visible' })
        expect(await section.innerText()).not.toContain('Nenhum follow-up')
      },
    )
  }, 120_000)
})
