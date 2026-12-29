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
})
