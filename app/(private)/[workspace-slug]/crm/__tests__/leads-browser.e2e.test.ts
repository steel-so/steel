import { createId } from '@paralleldrive/cuid2'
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
import { LEAD_ORIGINS } from '@/src/lib/crm-lead-origin'
import { prisma } from '@/src/lib/prisma'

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

async function workspaceWithLeads() {
  const { user, workspace } = await authenticatedOwner()
  await postJson(
    `/api/workspaces/${workspace.id}/crm/lead-scoring-rules`,
    { field: 'email', operator: 'is_not_empty', points: 80 },
    user.cookie,
  )
  const create = async (body: Record<string, unknown>) =>
    (
      await (
        await postJson(
          `/api/workspaces/${workspace.id}/crm/leads`,
          { source: 'Indicação', ...body },
          user.cookie,
        )
      ).json()
    ).data as { id: string; name: string }
  const jane = await create({
    name: 'Jane Doe',
    emails: ['jane@acme.com'],
    phones: ['81 99999-0000'],
    company: 'Acme',
  })
  const carlos = await create({
    name: 'Carlos Lima',
    emails: ['carlos@globex.com'],
    company: 'Globex',
  })
  await patchJson(
    `/api/workspaces/${workspace.id}/crm/leads/${jane.id}`,
    { ownerId: user.id, temperature: 'HOT' },
    user.cookie,
  )
  return { user, workspace, jane, carlos }
}

describe('Leads page (browser)', () => {
  it('should list leads in a table with the agreed columns and no kanban', async () => {
    const { user, workspace } = await workspaceWithLeads()

    await openAs(user.cookie, `/${workspace.slug}/crm/leads`, async (page) => {
      for (const header of [
        'Nome',
        'Telefone',
        'E-mail',
        'Empresa',
        'Vendedor responsável',
        'Motivo da perda',
        'Progresso',
        'Temperatura',
        'Estágio',
      ]) {
        await page
          .getByRole('columnheader', { name: header })
          .waitFor({ state: 'visible' })
      }

      const row = page.getByRole('row', { name: /Jane Doe/ })
      await row.waitFor({ state: 'visible' })
      expect(await row.innerText()).toContain('jane@acme.com')
      expect(await row.innerText()).toContain('Acme')
      expect(await row.innerText()).toContain('E2E User')
      expect(await row.innerText()).toContain('Quente')
      expect(await row.innerText()).toContain('Lead recebido')
      expect(
        await row.locator('[role="progressbar"][aria-valuenow="0"]').count(),
      ).toBe(1)

      expect(await page.getByRole('tab', { name: 'Kanban' }).count()).toBe(0)
      expect(await page.getByRole('tab', { name: 'Lista' }).count()).toBe(0)
    })
  }, 120_000)

  it('should open the lead detail sheet from a row and reach the full record', async () => {
    const { user, workspace, jane } = await workspaceWithLeads()

    await openAs(user.cookie, `/${workspace.slug}/crm/leads`, async (page) => {
      await page.getByRole('row', { name: /Jane Doe/ }).click()

      await page.getByText('Detalhe do lead').waitFor({ state: 'visible' })
      const dialog = page.getByRole('dialog')
      expect(await dialog.innerText()).toContain('Jane Doe')
      expect(await dialog.innerText()).toContain('Últimas atividades')
      expect(await dialog.innerText()).toContain('Notas')

      await dialog.getByRole('link', { name: 'Ver detalhes' }).click()
      await page.waitForURL(`**/crm/leads/${jane.id}`)
      await page
        .getByRole('heading', { name: 'Jane Doe' })
        .first()
        .waitFor({ state: 'visible' })
    })
  }, 120_000)

  it('should offer the ten funnel stages in the stage dropdown', async () => {
    const { user, workspace } = await workspaceWithLeads()

    await openAs(user.cookie, `/${workspace.slug}/crm/leads`, async (page) => {
      await page
        .getByRole('row', { name: /Jane Doe/ })
        .getByText('Lead recebido')
        .click()

      for (const label of STAGE_LABELS) {
        await page
          .getByRole('menuitem', { name: label })
          .waitFor({ state: 'visible' })
      }
    })
  }, 120_000)

  it('should ask for the loss reason when a lead is moved to Venda perdida', async () => {
    const { user, workspace, jane } = await workspaceWithLeads()

    await openAs(user.cookie, `/${workspace.slug}/crm/leads`, async (page) => {
      await page
        .getByRole('row', { name: /Jane Doe/ })
        .getByText('Lead recebido')
        .click()
      await page.getByRole('menuitem', { name: 'Venda perdida' }).click()

      const dialog = page.getByRole('dialog')
      await dialog.getByText('Motivo da perda').first().waitFor()
      const confirm = dialog.getByRole('button', { name: 'Confirmar perda' })
      expect(await confirm.isDisabled()).toBe(true)

      const options = await dialog
        .locator('#loss-reason option')
        .allInnerTexts()
      expect(options).toEqual([
        'Selecione um motivo',
        'Preço',
        'Contratação de concorrente',
        'Falta de orçamento',
        'Falta de interesse',
        'Ausência de retorno',
        'Produto incompatível com a necessidade',
        'Projeto cancelado',
        'Projeto adiado',
      ])

      await dialog.locator('#loss-reason').selectOption('PRICE')
      await confirm.click()

      await page
        .getByRole('row', { name: /Jane Doe/ })
        .getByTestId('lead-loss-cell')
        .getByText('Preço')
        .waitFor()
    })

    const lead = await (
      await getJson(
        `/api/workspaces/${workspace.id}/crm/leads/${jane.id}`,
        user.cookie,
      )
    ).json()
    expect(lead.data).toMatchObject({
      stage: 'LOST',
      closeResult: 'LOST',
      lossReason: 'PRICE',
    })
  }, 120_000)

  it('should close a lead as lost with a reason from the lead panel', async () => {
    const { user, workspace, jane } = await workspaceWithLeads()

    await openAs(user.cookie, `/${workspace.slug}/crm/leads`, async (page) => {
      await page
        .getByRole('row', { name: /Jane Doe/ })
        .getByText('Lead recebido')
        .click()
      await page
        .getByRole('menuitem', { name: 'Registros e histórico' })
        .click()

      await page.getByRole('button', { name: 'Marcar como perdido' }).click()
      const form = page.getByTestId('close-lost-form')
      const confirm = form.getByRole('button', { name: 'Confirmar perda' })
      expect(await confirm.isDisabled()).toBe(true)

      await form.locator('#lead-loss-reason').selectOption('PROJECT_POSTPONED')
      await form.locator('#lead-loss-resume').fill('2027-03-01')
      await form.locator('#lead-loss-detail').fill('Retoma depois do orçamento')
      await confirm.click()

      await page
        .getByRole('row', { name: /Jane Doe/ })
        .getByTestId('lead-loss-cell')
        .getByText('Projeto adiado')
        .waitFor()
    })

    const lead = await (
      await getJson(
        `/api/workspaces/${workspace.id}/crm/leads/${jane.id}`,
        user.cookie,
      )
    ).json()
    expect(lead.data).toMatchObject({
      stage: 'LOST',
      lossReason: 'PROJECT_POSTPONED',
      lossDetail: 'Retoma depois do orçamento',
      lostReason: 'Projeto adiado',
    })
    expect(lead.data.lossResumeAt).toEqual(expect.any(String))
  }, 120_000)

  it('should filter the table by company', async () => {
    const { user, workspace } = await workspaceWithLeads()

    await openAs(user.cookie, `/${workspace.slug}/crm/leads`, async (page) => {
      await page.getByRole('row', { name: /Carlos Lima/ }).waitFor()

      await page.getByRole('button', { name: 'Filtrar', exact: true }).click()
      await page.getByRole('button', { name: 'Acme', exact: true }).click()

      await page.getByRole('row', { name: /Jane Doe/ }).waitFor()
      await page
        .getByRole('row', { name: /Carlos Lima/ })
        .waitFor({ state: 'detached' })
    })
  }, 120_000)

  it('should create a lead with a listed origin and refuse a duplicate', async () => {
    const { user, workspace } = await authenticatedOwner()

    await openAs(user.cookie, `/${workspace.slug}/crm/leads`, async (page) => {
      const fill = async (name: string, email: string) => {
        await page.getByRole('button', { name: 'Novo lead' }).click()
        await page.locator('#new-lead-name').fill(name)
        await page.locator('#new-lead-email').fill(email)
        await page.locator('#new-lead-source').click()
      }

      await fill('Rita Alves', 'rita@acme.com')
      const options = page.getByRole('listbox').getByRole('option')
      await options.first().waitFor({ state: 'visible' })
      expect(await options.allInnerTexts()).toEqual([...LEAD_ORIGINS])
      await options.filter({ hasText: 'Indicação' }).click()
      await page.getByRole('button', { name: 'Criar lead' }).click()

      await page.getByRole('row', { name: /Rita Alves/ }).waitFor()
      const created = await (
        await getJson(`/api/workspaces/${workspace.id}/crm/leads`, user.cookie)
      ).json()
      expect(created.data).toHaveLength(1)
      expect(created.data[0].source).toBe('Indicação')

      await fill('Rita de novo', 'RITA@acme.com')
      await page
        .getByRole('listbox')
        .getByRole('option', { name: 'WhatsApp' })
        .click()
      await page.getByRole('button', { name: 'Criar lead' }).click()
      await page
        .getByText(/Já existe um lead com este e-mail ou telefone/)
        .first()
        .waitFor()

      const after = await (
        await getJson(`/api/workspaces/${workspace.id}/crm/leads`, user.cookie)
      ).json()
      expect(after.data).toHaveLength(1)
    })
  }, 120_000)

  it('should require an origin before creating', async () => {
    const { user, workspace } = await authenticatedOwner()

    await openAs(user.cookie, `/${workspace.slug}/crm/leads`, async (page) => {
      await page.getByRole('button', { name: 'Novo lead' }).click()
      await page.locator('#new-lead-name').fill('Sem origem')
      await page.locator('#new-lead-email').fill('sem@origem.com')
      await page.getByRole('button', { name: 'Criar lead' }).click()

      await page
        .getByText('Informe de onde veio o lead (origem).')
        .first()
        .waitFor()
      const leads = await (
        await getJson(`/api/workspaces/${workspace.id}/crm/leads`, user.cookie)
      ).json()
      expect(leads.data).toHaveLength(0)
    })
  }, 120_000)
})

describe('Contatos page (browser)', () => {
  it('should list contacts in the same table and open the detail sheet', async () => {
    const { user, workspace } = await authenticatedOwner()
    await postJson(
      `/api/workspaces/${workspace.id}/crm/people`,
      {
        name: 'Marina Costa',
        emails: ['marina@acme.com'],
        phones: ['81 98888-0000'],
        jobTitle: 'Diretora',
        city: 'Recife',
      },
      user.cookie,
    )

    await openAs(user.cookie, `/${workspace.slug}/crm/people`, async (page) => {
      for (const header of [
        'Nome',
        'Telefone',
        'E-mail',
        'Empresa',
        'Cargo',
        'Cidade',
        'Responsável',
        'Criado em',
      ]) {
        await page
          .getByRole('columnheader', { name: header })
          .waitFor({ state: 'visible' })
      }

      await page.getByRole('row', { name: /Marina Costa/ }).click()
      await page.getByText('Detalhe do contato').waitFor({ state: 'visible' })
      const dialog = page.getByRole('dialog')
      expect(await dialog.innerText()).toContain('Marina Costa')
      expect(await dialog.innerText()).toContain('Diretora')
      await dialog
        .getByRole('link', { name: 'Ver detalhes' })
        .waitFor({ state: 'visible' })
    })
  }, 120_000)
})

describe('Captura de leads', () => {
  it('should turn a public form submission into a lead through the page', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await (
      await postJson(
        `/api/workspaces/${workspace.id}/crm/forms`,
        {
          name: 'Fale conosco',
          action: 'LEAD',
          fields: [
            {
              key: 'nome',
              label: 'Nome',
              type: 'text',
              required: true,
              mapping: { target: 'lead', attribute: 'name' },
            },
            {
              key: 'email',
              label: 'E-mail',
              type: 'email',
              required: true,
              mapping: { target: 'lead', attribute: 'email' },
            },
          ],
        },
        user.cookie,
      )
    ).json()
    await postJson(
      `/api/workspaces/${workspace.id}/crm/forms/${created.data.id}/publish`,
      {},
      user.cookie,
    )

    const submitOnce = () =>
      openAs(user.cookie, `/f/${created.data.publicToken}`, async (page) => {
        await page.locator('#field-nome').fill('Paulo Mendes')
        await page.locator('#field-email').fill('paulo@empresa.com.br')
        await page.getByRole('button', { name: 'Enviar' }).click()
        await page
          .getByRole('button', { name: 'Enviar' })
          .waitFor({ state: 'detached' })
      })

    await submitOnce()
    await submitOnce()

    const leads = await (
      await getJson(`/api/workspaces/${workspace.id}/crm/leads`, user.cookie)
    ).json()
    expect(leads.data).toHaveLength(1)
    expect(leads.data[0]).toMatchObject({
      name: 'Paulo Mendes',
      source: 'Formulário do site',
    })

    await openAs(user.cookie, `/${workspace.slug}/crm/leads`, async (page) => {
      await page.getByRole('row', { name: /Paulo Mendes/ }).waitFor()
    })
  }, 180_000)

  it('should switch lead capture on for a WhatsApp line from the settings page', async () => {
    const { user, workspace } = await authenticatedOwner()
    const connection = await prisma.whatsAppConnection.create({
      data: {
        workspaceId: workspace.id,
        provider: 'ZAPI',
        label: 'Comercial',
        phoneNumber: '5581900000000',
        status: 'CONNECTED',
        zapiInstanceId: `inst-${createId()}`,
        createdById: user.id,
      },
    })

    await openAs(
      user.cookie,
      `/${workspace.slug}/settings/whatsapp`,
      async (page) => {
        const toggle = page.getByRole('switch', {
          name: /Captar contatos como leads/,
        })
        await toggle.waitFor({ state: 'visible' })
        expect(await toggle.getAttribute('aria-checked')).toBe('false')

        await toggle.click()

        await page.waitForFunction(
          () =>
            document
              .querySelector('[role="switch"]')
              ?.getAttribute('aria-checked') === 'true',
        )
        const deadline = Date.now() + 10_000
        let stored = false
        while (!stored && Date.now() < deadline) {
          stored =
            (
              await prisma.whatsAppConnection.findUnique({
                where: { id: connection.id },
                select: { captureLeads: true },
              })
            )?.captureLeads === true
          if (!stored) await new Promise((r) => setTimeout(r, 250))
        }
        expect(stored).toBe(true)
      },
    )
  }, 120_000)
})
