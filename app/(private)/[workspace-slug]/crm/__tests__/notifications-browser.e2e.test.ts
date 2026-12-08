import type { Browser, Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { launchBrowser, signedInContext } from '@/src/__tests__/helpers/browser'
import {
  addMember,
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

async function setup() {
  const { user, workspace } = await authenticatedOwner()
  const member = await addMember(workspace.id, 'MEMBER')
  return { owner: user, member, workspace }
}

async function assignNewLead(
  workspaceId: string,
  ownerCookie: string,
  memberId: string,
  name: string,
) {
  const created = await postJson(
    `/api/workspaces/${workspaceId}/crm/leads`,
    {
      name,
      emails: [`${name.toLowerCase().replace(/\s/g, '.')}@acme.com`],
      source: 'Indicação',
    },
    ownerCookie,
  )
  const lead = (await created.json()).data as { id: string }
  const res = await patchJson(
    `/api/workspaces/${workspaceId}/crm/leads/${lead.id}`,
    { ownerId: memberId },
    ownerCookie,
  )
  expect(res.status).toBe(200)
  return lead
}

async function unreadCount(workspaceId: string, cookie: string) {
  const res = await getJson(
    `/api/workspaces/${workspaceId}/notifications`,
    cookie,
  )
  return ((await res.json()).data as { unreadCount: number }).unreadCount
}

describe('CRM notification preferences (browser)', () => {
  it('should list the catalog kinds on the notifications settings page', async () => {
    const { member, workspace } = await setup()

    await openAs(
      member.cookie,
      `/${workspace.slug}/settings/notifications`,
      async (page) => {
        const card = page.getByTestId('crm-notification-preferences')
        await card.waitFor({ state: 'visible' })
        for (const label of [
          'Novo lead atribuído',
          'Lead qualificado',
          'Oportunidade criada',
          'Interesse comercial identificado pela IA',
          'Etapa alterada automaticamente',
          'Lead respondeu',
          'Proposta pendente',
          'Follow-up atrasado',
          'Venda realizada',
          'Prazo de meta próximo do fim',
          'Meta atingida',
          'Progresso da meta',
          'Meta em risco',
          'Contrato perto de vencer',
        ]) {
          expect(await card.innerText()).toContain(label)
        }
        // Members do not get the manager limits.
        expect(await page.getByTestId('crm-notification-limits').count()).toBe(
          0,
        )
      },
    )
  })

  it('should toggle a kind off and on and see the notice in the bell', async () => {
    const { owner, member, workspace } = await setup()

    // 1. Mute "Novo lead atribuído" on the screen.
    await openAs(
      member.cookie,
      `/${workspace.slug}/settings/notifications`,
      async (page) => {
        await page
          .getByRole('switch', { name: 'Silenciar Novo lead atribuído no app' })
          .click()
        await page
          .getByRole('switch', { name: 'Ativar Novo lead atribuído no app' })
          .waitFor({ state: 'visible' })
      },
    )

    // 2. A muted kind does not reach the bell.
    await assignNewLead(workspace.id, owner.cookie, member.id, 'Muted Lead')
    const base = `/api/workspaces/${workspace.id}/crm`
    const pipeline = await (
      await postJson(`${base}/pipelines`, { name: 'Vendas' }, owner.cookie)
    ).json()
    const stage = await postJson(
      `${base}/pipelines/${pipeline.data.id}/stages`,
      { name: 'Prospecção', category: 'OPEN' },
      owner.cookie,
    )
    expect(stage.status).toBe(201)
    const marker = await postJson(
      `${base}/opportunities`,
      { name: 'Marker', ownerId: member.id },
      owner.cookie,
    )
    expect(marker.status).toBe(201)
    await vi.waitFor(
      async () =>
        expect(await unreadCount(workspace.id, member.cookie)).toBe(1),
      { timeout: 15_000, interval: 300 },
    )
    await openAs(
      member.cookie,
      `/${workspace.slug}/crm/leads`,
      async (page) => {
        await page
          .getByRole('link', { name: 'Caixa de entrada: 1 não lidas' })
          .waitFor({ state: 'visible' })
      },
    )

    // 3. Turn it back on on the screen.
    await openAs(
      member.cookie,
      `/${workspace.slug}/settings/notifications`,
      async (page) => {
        await page
          .getByRole('switch', { name: 'Ativar Novo lead atribuído no app' })
          .click()
        await page
          .getByRole('switch', { name: 'Silenciar Novo lead atribuído no app' })
          .waitFor({ state: 'visible' })
      },
    )

    // 4. The next assignment shows up in the bell and in the inbox.
    await assignNewLead(workspace.id, owner.cookie, member.id, 'Visible Lead')
    await vi.waitFor(
      async () =>
        expect(await unreadCount(workspace.id, member.cookie)).toBe(2),
      { timeout: 15_000, interval: 300 },
    )
    await openAs(
      member.cookie,
      `/${workspace.slug}/crm/leads`,
      async (page) => {
        const bell = page.getByRole('link', {
          name: 'Caixa de entrada: 2 não lidas',
        })
        await bell.waitFor({ state: 'visible' })
        await bell.click()
        await page
          .getByText('Lead atribuído a você: Visible Lead')
          .first()
          .waitFor({ state: 'visible' })
        expect(
          await page.getByText('Lead atribuído a você: Muted Lead').count(),
        ).toBe(0)
      },
    )
  })

  it('should lock the in-app switch of a mandatory kind', async () => {
    const { owner, member, workspace } = await setup()
    await patchJson(
      `/api/workspaces/${workspace.id}/crm/notification-settings`,
      { mandatoryNotificationKinds: ['LEAD_REPLIED'] },
      owner.cookie,
    )

    await openAs(
      member.cookie,
      `/${workspace.slug}/settings/notifications`,
      async (page) => {
        const row = page.getByTestId('crm-notification-row-LEAD_REPLIED')
        await row.waitFor({ state: 'visible' })
        expect(await row.innerText()).toContain('Obrigatório')
        const inApp = row.getByRole('switch', { name: /no app$/ })
        expect(await inApp.isDisabled()).toBe(true)
      },
    )
  })

  it('should let the owner save the manager limits on the same page', async () => {
    const { owner, workspace } = await setup()

    await openAs(
      owner.cookie,
      `/${workspace.slug}/settings/notifications`,
      async (page) => {
        const limits = page.getByTestId('crm-notification-limits')
        await limits.waitFor({ state: 'visible' })

        const cap = page.getByLabel('Limite diário por usuário')
        await cap.fill('20')
        await page.getByLabel('Início do silêncio').fill('22:00')
        await page.getByLabel('Fim do silêncio').fill('07:00')
        await page
          .getByRole('switch', { name: 'Tornar obrigatório Venda realizada' })
          .click()
        await page.getByRole('button', { name: 'Salvar limites' }).click()
        await page.getByText('Limites de notificação salvos').waitFor()
      },
    )

    const saved = await getJson(
      `/api/workspaces/${workspace.id}/crm/notification-settings`,
      owner.cookie,
    )
    expect((await saved.json()).data).toMatchObject({
      crmNotificationDailyCapPerUser: 20,
      crmNotificationQuietStart: '22:00',
      crmNotificationQuietEnd: '07:00',
      mandatoryNotificationKinds: ['SALE_WON'],
    })
  })
})
