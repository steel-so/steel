import type { Browser, Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchBrowser, signedInContext } from '@/src/__tests__/helpers/browser'
import { addMember, authenticatedOwner } from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import { prisma } from '@/src/lib/prisma'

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

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000)

/** Ana sold R$ 500 and Bia R$ 1.500 this month; the owner sold nothing. */
async function seed() {
  const { user: owner, workspace } = await authenticatedOwner()
  const ana = await addMember(workspace.id, 'MEMBER')
  const bia = await addMember(workspace.id, 'MEMBER')
  await prisma.user.update({ where: { id: owner.id }, data: { name: 'Zélia' } })
  await prisma.user.update({ where: { id: ana.id }, data: { name: 'Ana' } })
  await prisma.user.update({ where: { id: bia.id }, data: { name: 'Bia' } })

  for (const [name, seller, amount] of [
    ['Venda da Ana', ana, 500],
    ['Venda da Bia', bia, 1500],
  ] as const) {
    await prisma.crmLead.create({
      data: {
        workspaceId: workspace.id,
        createdById: owner.id,
        name,
        ownerId: seller.id,
        stage: 'WON',
        closeResult: 'WON',
        closedAt: hoursAgo(1),
        closedAmount: amount,
        createdAt: hoursAgo(2),
      },
    })
  }
  return { owner, workspace }
}

const names = (page: Page) =>
  page
    .getByRole('table', { name: 'Desempenho individual' })
    .locator('tbody tr td:nth-child(2)')
    .allTextContents()

describe('Sales performance report (browser)', () => {
  it('should open the report and sort the individual table', async () => {
    const { owner, workspace } = await seed()

    await openAs(
      owner.cookie,
      `/${workspace.slug}/crm/reports/sales-performance`,
      async (page) => {
        const table = page.getByRole('table', { name: 'Desempenho individual' })
        await table.waitFor()

        expect(
          await page
            .getByLabel('Resumo')
            .locator('[data-kpi="totalRevenue"]')
            .textContent(),
        ).toContain('2.000,00')
        expect(
          await page
            .getByRole('link', { name: 'Abrir painel' })
            .getAttribute('href'),
        ).toBe(`/${workspace.slug}/crm/dashboards`)
        expect(await names(page)).toEqual(['Bia', 'Ana', 'Zélia'])

        await table.getByRole('button', { name: 'Vendedor' }).click()
        expect(await names(page)).toEqual(['Ana', 'Bia', 'Zélia'])
        await table.getByRole('button', { name: 'Vendedor' }).click()
        expect(await names(page)).toEqual(['Zélia', 'Bia', 'Ana'])

        await table.getByRole('button', { name: 'Receita' }).click()
        expect(await names(page)).toEqual(['Bia', 'Ana', 'Zélia'])
        await table.getByRole('button', { name: 'Receita' }).click()
        expect(await names(page)).toEqual(['Zélia', 'Ana', 'Bia'])
        expect(
          await table
            .getByRole('columnheader', { name: 'Receita' })
            .getAttribute('aria-sort'),
        ).toBe('ascending')
      },
    )
  })

  it('should switch to the team table and filter by seller', async () => {
    const { owner, workspace } = await seed()
    await prisma.whatsAppTeam.create({
      data: {
        workspaceId: workspace.id,
        name: 'Time Sul',
        members: {
          create: (
            await prisma.membership.findMany({
              where: { workspaceId: workspace.id, role: 'MEMBER' },
            })
          ).map((member) => ({ userId: member.userId })),
        },
      },
    })

    await openAs(
      owner.cookie,
      `/${workspace.slug}/crm/reports/sales-performance`,
      async (page) => {
        await page
          .getByRole('table', { name: 'Desempenho individual' })
          .waitFor()

        await page.getByRole('tab', { name: 'Por equipe' }).click()
        const team = page.getByRole('table', { name: 'Desempenho por equipe' })
        await team.waitFor()
        expect(await team.getByText('Time Sul').isVisible()).toBe(true)

        await page.getByRole('tab', { name: 'Individual' }).click()
        await page.getByLabel('Filtrar por Usuário').click()
        await page.locator('label', { hasText: 'Ana' }).click()
        await page.keyboard.press('Escape')
        await page
          .getByRole('table', { name: 'Desempenho individual' })
          .locator('tbody tr')
          .first()
          .waitFor()
        await page.waitForFunction(
          () =>
            document.querySelectorAll(
              'table[aria-label="Desempenho individual"] tbody tr',
            ).length === 1,
        )
        expect(await names(page)).toEqual(['Ana'])
      },
    )
  })

  it('should show a member only their own row', async () => {
    const { workspace } = await seed()
    const member = await addMember(workspace.id, 'MEMBER')
    await prisma.user.update({
      where: { id: member.id },
      data: { name: 'Caio' },
    })

    await openAs(
      member.cookie,
      `/${workspace.slug}/crm/reports/sales-performance`,
      async (page) => {
        await page
          .getByRole('table', { name: 'Desempenho individual' })
          .waitFor()

        expect(await names(page)).toEqual(['Caio'])
        expect(
          await page.getByRole('tab', { name: 'Por equipe' }).count(),
        ).toBe(0)
        expect(
          await page
            .getByText(/Você vê apenas os seus próprios números/)
            .isVisible(),
        ).toBe(true)
      },
    )
  })
})
