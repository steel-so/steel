import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  type FetchRoute,
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import '@/src/__tests__/helpers/dom-matchers'
import { CrmOpportunitiesTable } from '../crm-opportunities-table'

const notify = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/crm/opportunities',
  useParams: () => ({ 'workspace-slug': 'acme' }),
}))

const OPPORTUNITY = {
  id: 'o1',
  name: 'Renovação anual — Acme',
  amount: 48000,
  pipelineId: 'pl1',
  stageId: 'st2',
  probability: 60,
  closeDate: null,
  companyId: 'c1',
  pointOfContactId: 'p1',
  ownerId: 'u1',
  createdById: 'u1',
  updatedById: 'u1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  customFields: {},
}

function baseRoutes(opportunities: unknown[] = [OPPORTUNITY]): FetchRoute[] {
  return [
    { match: /\/crm\/opportunities$/, data: opportunities },
    { match: /\/crm\/companies$/, data: [{ id: 'c1', name: 'Acme Ltda' }] },
    { match: /\/crm\/people$/, data: [{ id: 'p1', name: 'Ada Lovelace' }] },
    { match: /\/crm\/members$/, data: [{ id: 'u1', name: 'Ana Souza' }] },
    { match: /\/crm\/pipelines$/, data: [{ id: 'pl1', name: 'Vendas B2B' }] },
    {
      match: /\/crm\/pipelines\/pl1\/stages$/,
      data: [
        { id: 'st1', name: 'Prospecção' },
        { id: 'st2', name: 'Negociação' },
      ],
    },
    { match: /\/crm\/products$/, data: [] },
    { match: '/crm/custom-fields', data: [] },
    { match: /line-items$/, data: [] },
    { match: '/crm/activities', data: [] },
  ]
}

function renderTable() {
  return renderWithQuery(
    <CrmOpportunitiesTable workspaceId='ws1' slug='acme' />,
  )
}

/** Fills the required field of the create dialog and submits it. */
async function createFromDialog(label: string, value: string) {
  const dialog = await screen.findByRole('dialog')
  const input = within(dialog).getByLabelText(label)
  fireEvent.change(input, { target: { value } })
  const submit = within(dialog).getByRole('button', {
    name: 'Criar',
  }) as HTMLButtonElement
  await waitFor(() => expect(submit.disabled).toBe(false))
  fireEvent.click(submit)
}

describe('<CrmOpportunitiesTable />', { timeout: 15_000 }, () => {
  beforeEach(() => window.localStorage.clear())

  it('resolves pipeline, stage, company, contact and owner names', async () => {
    mockFetch(baseRoutes())
    renderTable()

    const row = (await screen.findByText('Renovação anual — Acme')).closest(
      'tr',
    ) as HTMLElement
    expect(within(row).getByText(/R\$\s?48\.000/)).toBeTruthy()
    expect(within(row).getByText('60')).toBeTruthy()
    expect(await within(row).findByText('Vendas B2B')).toBeTruthy()
    expect(await within(row).findByText('Negociação')).toBeTruthy()
    expect(within(row).getByText('Acme Ltda')).toBeTruthy()
    expect(within(row).getByText('Ada Lovelace')).toBeTruthy()
  })

  it('creates an opportunity with a default name', async () => {
    const fetchSpy = mockFetch([
      ...baseRoutes([]),
      {
        method: 'POST',
        match: /\/crm\/opportunities$/,
        data: { ...OPPORTUNITY, id: 'o2', name: 'Sem título' },
      },
    ])
    renderTable()
    await screen.findByText('Nada por aqui ainda')

    fireEvent.click(screen.getByRole('button', { name: 'Nova oportunidade' }))
    await createFromDialog('Nome', 'Renovação Beta')

    await waitFor(() =>
      expect(fetchBody(fetchSpy, /\/crm\/opportunities$/)).toEqual({
        name: 'Renovação Beta',
      }),
    )
  })

  it('opens the details panel with line items and the activity feed', async () => {
    mockFetch(baseRoutes())
    renderTable()
    const row = (await screen.findByText('Renovação anual — Acme')).closest(
      'tr',
    ) as HTMLElement

    fireEvent.click(within(row).getByText('Renovação anual — Acme'))

    expect(
      (await screen.findAllByText('Produtos e serviços')).length,
    ).toBeGreaterThan(0)
    expect(
      await screen.findByText(
        'Sem itens. O valor da oportunidade é editável manualmente.',
      ),
    ).toBeTruthy()
    expect(screen.getByText('Atividade')).toBeTruthy()
    expect(screen.getByText('Gerar proposta')).toBeTruthy()
  })

  it('opens the panel from the ?record link', async () => {
    window.history.replaceState(null, '', '/?record=o1')
    mockFetch(baseRoutes())
    renderTable()

    expect(await screen.findByText('Gerar proposta')).toBeInTheDocument()
    window.history.replaceState(null, '', '/')
  })

  it('opens the create dialog from the ?new link', async () => {
    window.history.replaceState(null, '', '/?new=1')
    mockFetch(baseRoutes())
    renderTable()

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    window.history.replaceState(null, '', '/')
  })
})
