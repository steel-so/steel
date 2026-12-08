import { createId } from '@paralleldrive/cuid2'
import type { Browser, Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchBrowser, signedInContext } from '@/src/__tests__/helpers/browser'
import { addMember, authenticatedOwner } from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import { prisma } from '@/src/lib/prisma'

/**
 * Ajustes > Integrações in a real browser: the unified status list, the last
 * successful sync in São Paulo time, and Reconectar starting the OAuth
 * re-consent (the provider's own screen is stubbed; the request URL is what
 * is asserted).
 */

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

async function seedExpiredInstagram(workspaceId: string, userId: string) {
  const connection = await prisma.crmSocialConnection.create({
    data: {
      workspaceId,
      createdById: userId,
      platform: 'INSTAGRAM',
      externalAccountId: `ig-${createId()}`,
      accountName: '@steel.browser',
      status: 'EXPIRED',
    },
  })
  await prisma.integrationSyncState.create({
    data: {
      kind: 'SOCIAL',
      targetId: connection.id,
      lastSyncAt: new Date('2026-12-10T13:30:00.000Z'),
      lastAttemptAt: new Date('2026-12-10T13:30:00.000Z'),
    },
  })
  return connection
}

describe('Integrations page (browser)', () => {
  it('shows the status badge, the reason and the last sync date', async () => {
    const { user, workspace } = await authenticatedOwner()
    const connection = await seedExpiredInstagram(workspace.id, user.id)

    await openAs(
      user.cookie,
      `/${workspace.slug}/settings/integrations`,
      async (page) => {
        const row = page.getByTestId(`integration-row-SOCIAL-${connection.id}`)
        await row.waitFor()
        expect(await row.getAttribute('data-status')).toBe('ERROR')
        expect(await row.getByText('@steel.browser').count()).toBe(1)
        expect(
          await row.getByTestId('integration-status-badge').textContent(),
        ).toBe('Erro')
        expect(await row.getByText(/O acesso expirou/).count()).toBe(1)
        expect(await row.getByTestId('integration-last-sync').textContent()).toBe(
          '10/12/2026, 10:30',
        )
      },
    )
  })

  it('starts the re-consent when Reconectar is clicked', async () => {
    const { user, workspace } = await authenticatedOwner()
    const connection = await seedExpiredInstagram(workspace.id, user.id)
    const connectPath = `/api/workspaces/${workspace.id}/crm/social/instagram/connect`

    await openAs(
      user.cookie,
      `/${workspace.slug}/settings/integrations`,
      async (page) => {
        await page.route(`**${connectPath}*`, (route) =>
          route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }),
        )
        const row = page.getByTestId(`integration-row-SOCIAL-${connection.id}`)
        await row.waitFor()

        const [request] = await Promise.all([
          page.waitForRequest((req) => req.url().includes(connectPath)),
          row.getByRole('button', { name: 'Reconectar' }).click(),
        ])

        const url = new URL(request.url())
        expect(url.pathname).toBe(connectPath)
        expect(url.searchParams.get('returnTo')).toBe('integrations')
      },
    )
  })

  it('toasts the result of the OAuth callback', async () => {
    const { user, workspace } = await authenticatedOwner()

    await openAs(
      user.cookie,
      `/${workspace.slug}/settings/integrations?reconnect=connected&provider=social`,
      async (page) => {
        await page
          .getByText('Integração reconectada com sucesso.')
          .waitFor()
      },
    )

    await openAs(
      user.cookie,
      `/${workspace.slug}/settings/integrations?reconnect=error&provider=social&reason=access_denied`,
      async (page) => {
        await page
          .getByText(
            'Não foi possível reconectar a integração (access_denied).',
          )
          .waitFor()
      },
    )
  })

  it('lets a member read the status but not reconnect what they did not connect', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')
    const connection = await seedExpiredInstagram(workspace.id, user.id)

    await openAs(
      member.cookie,
      `/${workspace.slug}/settings/integrations`,
      async (page) => {
        const row = page.getByTestId(`integration-row-SOCIAL-${connection.id}`)
        await row.waitFor()
        expect(await row.getAttribute('data-status')).toBe('ERROR')
        expect(await row.getByRole('button', { name: 'Reconectar' }).count()).toBe(
          0,
        )
      },
    )
  })
})
