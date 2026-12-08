import type { Browser, Page } from 'playwright-core'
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

/** A lead whose first contact attempt moved it to "Em atendimento". */
async function leadWithStageEvent() {
  const owner = await authenticatedOwner()
  const { user, workspace } = owner
  const root = `/api/workspaces/${workspace.id}/crm/leads`
  const created = await (
    await postJson(
      root,
      {
        name: 'Revert Lead',
        emails: ['revert.lead@acme.com'],
        source: 'Indicação',
      },
      user.cookie,
    )
  ).json()
  const leadId = created.data.id as string
  await postJson(
    `${root}/${leadId}/contact-attempts`,
    { contactedWith: 'Revert Lead', channel: 'PHONE', outcome: 'ATTEMPTED' },
    user.cookie,
  )
  const events = (await (
    await getJson(`${root}/${leadId}/stage-events`, user.cookie)
  ).json()) as { data: { id: string; revertedAt: string | null }[] }
  return { owner, leadId, root, eventId: events.data[0].id }
}

async function stageOf(root: string, leadId: string, cookie: string) {
  const lead = await (await getJson(`${root}/${leadId}`, cookie)).json()
  return lead.data.stage as string
}

const linkPath = (slug: string, leadId: string, eventId: string) =>
  `/${slug}/crm/leads?record=${leadId}&revert=${eventId}`

describe('lead record ?revert link (browser)', () => {
  it('should focus the history entry and ask before reverting', async () => {
    const { owner, leadId, eventId } = await leadWithStageEvent()

    await openAs(
      owner.user.cookie,
      linkPath(owner.workspace.slug, leadId, eventId),
      async (page) => {
        await page
          .getByText('Reverter movimentação automática?')
          .waitFor({ state: 'visible' })
        expect(
          await page
            .locator(`[data-event-id="${eventId}"]`)
            .getAttribute('data-focused'),
        ).toBe('true')

        await page.getByRole('button', { name: 'Cancelar' }).click()
        await page
          .getByText('Reverter movimentação automática?')
          .waitFor({ state: 'hidden' })
        expect(new URL(page.url()).searchParams.has('revert')).toBe(false)
        // The history keeps its own Reverter button.
        await page
          .locator(`[data-event-id="${eventId}"]`)
          .getByRole('button', { name: 'Reverter' })
          .waitFor({ state: 'visible' })
      },
    )
  })

  it('should revert on confirmation and drop the param from the URL', async () => {
    const { owner, leadId, root, eventId } = await leadWithStageEvent()
    expect(await stageOf(root, leadId, owner.user.cookie)).toBe('IN_SERVICE')

    await openAs(
      owner.user.cookie,
      linkPath(owner.workspace.slug, leadId, eventId),
      async (page) => {
        await page
          .getByText('Reverter movimentação automática?')
          .waitFor({ state: 'visible' })
        await page.getByTestId('lead-revert-confirm').click()
        await page
          .getByText('Mudança de etapa desfeita')
          .waitFor({ state: 'visible' })
        expect(new URL(page.url()).searchParams.has('revert')).toBe(false)
      },
    )
    expect(await stageOf(root, leadId, owner.user.cookie)).toBe('RECEIVED')
  })

  it('should tell an already reverted move with a toast and no dialog', async () => {
    const { owner, leadId, root, eventId } = await leadWithStageEvent()
    const reverted = await postJson(
      `${root}/${leadId}/stage-events/${eventId}/revert`,
      {},
      owner.user.cookie,
    )
    expect(reverted.status).toBe(200)

    await openAs(
      owner.user.cookie,
      linkPath(owner.workspace.slug, leadId, eventId),
      async (page) => {
        await page
          .getByText('Esta movimentação automática já foi revertida.')
          .waitFor({ state: 'visible' })
        expect(
          await page.getByText('Reverter movimentação automática?').count(),
        ).toBe(0)
        expect(new URL(page.url()).searchParams.has('revert')).toBe(false)
      },
    )
  })

  it('should tell an unknown history id with a toast and no dialog', async () => {
    const { owner, leadId } = await leadWithStageEvent()

    await openAs(
      owner.user.cookie,
      linkPath(owner.workspace.slug, leadId, 'does-not-exist'),
      async (page) => {
        await page
          .getByText(
            'Esta movimentação não foi encontrada no histórico do lead.',
          )
          .waitFor({ state: 'visible' })
        expect(
          await page.getByText('Reverter movimentação automática?').count(),
        ).toBe(0)
        expect(new URL(page.url()).searchParams.has('revert')).toBe(false)
      },
    )
  })
})
