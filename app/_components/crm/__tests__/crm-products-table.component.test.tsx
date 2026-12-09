import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  type FetchRoute,
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { CrmProductsTable } from '../crm-products-table'

const notify = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/crm/products',
}))

const PRODUCT = {
  id: 'pr1',
  name: 'Plano Pro',
  sku: 'PRO-001',
  unitPrice: 199.9,
  billingType: 'MONTHLY',
  kind: 'PRODUCT',
  description: null,
  active: true,
  createdById: 'u1',
  updatedById: 'u1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
}

function baseRoutes(products: unknown[] = [PRODUCT]): FetchRoute[] {
  return [
    { match: /\/crm\/products$/, data: products },
    { match: /\/crm\/members$/, data: [{ id: 'u1', email: 'ana@acme.com' }] },
  ]
}

function renderTable() {
  return renderWithQuery(<CrmProductsTable workspaceId='ws1' slug='acme' />)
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

describe('<CrmProductsTable />', { timeout: 15_000 }, () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('renders price, billing label and the active switch', async () => {
    mockFetch(baseRoutes())
    renderTable()

    const row = (await screen.findByText('Plano Pro')).closest(
      'tr',
    ) as HTMLElement
    expect(within(row).getByText('PRO-001')).toBeTruthy()
    // Grid money cells round to whole reais.
    expect(within(row).getByText(/R\$\s?200$/)).toBeTruthy()
    expect(within(row).getByText('Mensal')).toBeTruthy()
    expect(within(row).getByText('Sim')).toBeTruthy()
    expect(within(row).getByText('Produto')).toBeTruthy()
  })

  it('creates a product with the default billing type and the active flag on', async () => {
    const fetchSpy = mockFetch([
      ...baseRoutes([]),
      {
        method: 'POST',
        match: /\/crm\/products$/,
        data: { ...PRODUCT, id: 'pr2', name: 'Sem título' },
      },
    ])
    renderTable()
    await screen.findByText('Você ainda não tem produtos nem serviços.')

    expect(
      screen.getAllByRole('button', { name: 'Novo produto ou serviço' }),
    ).toHaveLength(1)
    fireEvent.click(
      screen.getByRole('button', { name: 'Novo produto ou serviço' }),
    )
    await createFromDialog('Nome', 'Plano Basic')

    await waitFor(() =>
      expect(fetchBody(fetchSpy, /\/crm\/products$/)).toEqual({
        name: 'Plano Basic',
        billingType: 'ONE_TIME',
        kind: 'PRODUCT',
        active: true,
      }),
    )
  })

  it('filters the list by kind from the filter popover', async () => {
    mockFetch(
      baseRoutes([
        { ...PRODUCT, kind: 'PRODUCT' },
        { ...PRODUCT, id: 'pr2', name: 'Consultoria', kind: 'SERVICE' },
      ]),
    )
    renderTable()
    await screen.findByText('Consultoria')

    fireEvent.click(screen.getByRole('button', { name: 'Filtrar' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Serviço' }))

    expect(screen.queryByText('Plano Pro')).toBeNull()
    expect(screen.getByText('Consultoria')).toBeTruthy()
  })

  it('shows loading skeletons before the list resolves', async () => {
    let release: (v: unknown) => void = () => {}
    mockFetch([
      {
        match: /\/crm\/products$/,
        handler: () =>
          new Promise((r) => {
            release = r
          }),
      },
      { match: /\/crm\/members$/, data: [] },
    ])
    const { container } = renderTable()

    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-slot="skeleton"]').length,
      ).toBeGreaterThan(0),
    )
    expect(
      screen.queryByText('Você ainda não tem produtos nem serviços.'),
    ).toBeNull()

    release([])
    expect(
      await screen.findByText('Você ainda não tem produtos nem serviços.'),
    ).toBeTruthy()
  })
})
