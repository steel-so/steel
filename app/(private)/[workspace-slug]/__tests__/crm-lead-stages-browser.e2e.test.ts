import { type Browser, chromium } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  getJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

const STAGE_LABELS = [
  'Lead recebido',
  'Lead qualificado',
  'Em atendimento',
  'Demonstração agendada',
  'Demonstração realizada',
  'Proposta enviada',
  'Em negociação',
  'Aguardando aprovação',
  'Venda realizada',
  'Venda perdida',
]

describe('CRM lead stage dropdown (Chromium)', () => {
  let browser: Browser

  beforeAll(async () => {
    browser = await chromium.launch()
  }, 60_000)

  afterAll(async () => {
    await browser?.close()
  })

  it('lists the ten funnel stages and moves the lead manually', async () => {
    const { user, workspace } = await authenticatedOwner()
    const token = /better-auth\.session_token=([^;]+)/.exec(user.cookie)?.[1]
    expect(token).toBeTruthy()

    const created = await (
      await postJson(
        `/api/workspaces/${workspace.id}/crm/leads`,
        {
          name: 'Lead do Funil',
          source: 'Indicação',
          emails: ['funil@acme.com'],
        },
        user.cookie,
      )
    ).json()
    const leadId = created.data.id as string

    const context = await browser.newContext()
    try {
      await context.addCookies([
        {
          name: 'better-auth.session_token',
          value: token as string,
          url: BASE_URL,
        },
        { name: 'nx_cookie_consent', value: 'rejected', url: BASE_URL },
      ])
      const page = await context.newPage()
      await page.goto(
        `${BASE_URL}/${workspace.slug}/crm/leads?record=${leadId}`,
        { waitUntil: 'load' },
      )

      const trigger = page.getByRole('combobox', { name: 'Etapa do lead' })
      await trigger.waitFor({ state: 'visible', timeout: 30_000 })
      expect(await trigger.innerText()).toContain('Lead recebido')

      await trigger.click()
      const options = page.getByRole('option')
      await options.first().waitFor({ state: 'visible', timeout: 10_000 })
      const labels = (await options.allInnerTexts()).map((text) => text.trim())
      expect(labels).toEqual(STAGE_LABELS)

      await page.getByRole('option', { name: 'Em negociação' }).click()
      await page
        .getByRole('combobox', { name: 'Etapa do lead' })
        .filter({ hasText: 'Em negociação' })
        .waitFor({ state: 'visible', timeout: 15_000 })

      const lead = await (
        await getJson(
          `/api/workspaces/${workspace.id}/crm/leads/${leadId}`,
          user.cookie,
        )
      ).json()
      expect(lead.data.stage).toBe('NEGOTIATION')
    } finally {
      await context.close()
    }
  }, 120_000)
})
