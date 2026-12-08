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

describe('Record history timeline (browser)', () => {
  it('should show the before → after of an edited field on the lead page', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads`,
      {
        name: 'Jane Doe',
        emails: ['jane@acme.com'],
        source: 'Indicação',
        jobTitle: 'Gerente',
      },
      user.cookie,
    )
    const lead = (await created.json()).data as { id: string }

    // The edit goes through the API (what the lead form sends); the page must
    // show it with the diff and who did it.
    const updated = await patchJson(
      `/api/workspaces/${workspace.id}/crm/leads/${lead.id}`,
      { jobTitle: 'Diretor' },
      user.cookie,
    )
    expect(updated.status).toBe(200)

    await openAs(
      user.cookie,
      `/${workspace.slug}/crm/leads/${lead.id}`,
      async (page) => {
        await page
          .getByRole('button', { name: /Histórico/ })
          .first()
          .click()
        const timeline = page.getByTestId('crm-timeline')
        await timeline.waitFor({ state: 'visible' })

        const entry = timeline
          .getByTestId('timeline-entry')
          .filter({ hasText: 'Cargo' })
          .first()
        await entry.waitFor({ state: 'visible' })
        expect(await entry.textContent()).toContain(user.name)

        await entry.getByRole('button', { name: 'Ver detalhes' }).click()
        const diff = entry.getByTestId('timeline-diff')
        await diff.waitFor({ state: 'visible' })
        const text = (await diff.textContent()) ?? ''
        expect(text).toContain('Cargo')
        expect(text).toContain('Gerente')
        expect(text).toContain('Diretor')
      },
    )
  })

  it('should filter the timeline by category chip', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads`,
      {
        name: 'Carlos Lima',
        emails: ['carlos@globex.com'],
        jobTitle: 'Analista',
        source: 'Indicação',
      },
      user.cookie,
    )
    const lead = (await created.json()).data as { id: string }
    await patchJson(
      `/api/workspaces/${workspace.id}/crm/leads/${lead.id}`,
      { jobTitle: 'Coordenador' },
      user.cookie,
    )

    await openAs(
      user.cookie,
      `/${workspace.slug}/crm/leads/${lead.id}`,
      async (page) => {
        await page
          .getByRole('button', { name: /Histórico/ })
          .first()
          .click()
        const timeline = page.getByTestId('crm-timeline')
        await timeline.waitFor({ state: 'visible' })
        await timeline
          .getByTestId('timeline-entry')
          .first()
          .waitFor({ state: 'visible' })

        await timeline.getByTestId('timeline-chip-PROFILE_CHANGE').click()
        await page.waitForFunction(() => {
          const rows = document.querySelectorAll(
            '[data-testid="timeline-entry"]',
          )
          return (
            rows.length > 0 &&
            [...rows].every(
              (row) => row.getAttribute('data-category') === 'PROFILE_CHANGE',
            )
          )
        })
        expect(
          await timeline.getByTestId('timeline-entry').count(),
        ).toBeGreaterThan(0)
      },
    )
  })
})
