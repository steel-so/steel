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

vi.mock('@/lib/notify', () => ({
  notify: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/crm/opportunities',
  useParams: () => ({ 'workspace-slug': 'acme' }),
}))

const base = {
  amount: 1000,
  pipelineId: 'pl1',
  probability: null,
  closeDate: null,
  companyId: null,
  pointOfContactId: null,
  ownerId: null,
  createdById: 'u1',
  updatedById: 'u1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  customFields: {},
}

const OPEN_DEAL = {
  ...base,
  id: 'o1',
  name: 'Internet matriz',
  stageId: 'st-open',
  productId: 'prod1',
  lossReason: null,
}
const LOST_DEAL = {
  ...base,
  id: 'o2',
  name: 'VoIP matriz',
  stageId: 'st-lost',
  productId: 'prod2',
  lossReason: 'NO_BUDGET',
}

function routes(): FetchRoute[] {
  return [
    { match: /\/crm\/opportunities$/, data: [OPEN_DEAL, LOST_DEAL] },
    { match: /\/crm\/companies$/, data: [] },
    { match: /\/crm\/people$/, data: [] },
    { match: /\/crm\/members$/, data: [] },
    { match: /\/crm\/pipelines$/, data: [{ id: 'pl1', name: 'Vendas' }] },
    {
      match: /\/crm\/pipelines\/pl1\/stages$/,
      data: [
        { id: 'st-open', name: 'Prospecção', position: 0, category: 'OPEN' },
        { id: 'st-lost', name: 'Perdido', position: 1, category: 'LOST' },
      ],
    },
    {
      match: /\/crm\/products$/,
      data: [
        { id: 'prod1', name: 'Internet 500', active: true },
        { id: 'prod2', name: 'VoIP', active: true },
      ],
    },
    { match: '/crm/custom-fields', data: [] },
    { match: /line-items$/, data: [] },
    { match: '/crm/activities', data: [] },
  ]
}

describe('<CrmOpportunitiesTable /> product, loss reason and reopen', {
  timeout: 15_000,
}, () => {
  beforeEach(() => window.localStorage.clear())

  it('shows the product and the loss reason of each deal', async () => {
    mockFetch(routes())
    renderWithQuery(<CrmOpportunitiesTable workspaceId='ws1' slug='acme' />)

    const lostRow = (await screen.findByText('VoIP matriz')).closest(
      'tr',
    ) as HTMLElement
    expect(await within(lostRow).findByText('VoIP')).toBeTruthy()
    expect(await within(lostRow).findByText('Falta de orçamento')).toBeTruthy()
  })

  it('filters the list by product, loss reason and funnel', async () => {
    mockFetch(routes())
    renderWithQuery(<CrmOpportunitiesTable workspaceId='ws1' slug='acme' />)
    await screen.findByText('Internet matriz')
    fireEvent.click(screen.getByRole('button', { name: 'Filtrar' }))

    fireEvent.change(await screen.findByLabelText('Filtrar por produto'), {
      target: { value: 'prod2' },
    })
    await waitFor(() =>
      expect(screen.queryByText('Internet matriz')).toBeNull(),
    )
    expect(screen.getByText('VoIP matriz')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Filtrar por produto'), {
      target: { value: '' },
    })
    fireEvent.change(screen.getByLabelText('Filtrar por motivo da perda'), {
      target: { value: 'NO_BUDGET' },
    })
    await waitFor(() =>
      expect(screen.queryByText('Internet matriz')).toBeNull(),
    )
    expect(screen.getByText('VoIP matriz')).toBeInTheDocument()
  })

  it('offers Reabrir on the lost deal row menu and posts the reason', async () => {
    const fetchSpy = mockFetch([
      ...routes(),
      {
        method: 'POST',
        match: '/crm/opportunities/o2/reopen',
        data: { ...LOST_DEAL, stageId: 'st-open', lossReason: null },
      },
    ])
    renderWithQuery(<CrmOpportunitiesTable workspaceId='ws1' slug='acme' />)
    await screen.findByText('VoIP matriz')

    fireEvent.click(
      await screen.findByRole('button', { name: 'Ações de VoIP matriz' }),
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Reabrir' }))
    fireEvent.change(await screen.findByLabelText('Motivo da reabertura'), {
      target: { value: 'Orçamento aprovado' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reabrir' }))

    await waitFor(() =>
      expect(
        fetchBody(fetchSpy, '/crm/opportunities/o2/reopen', 'POST'),
      ).toEqual({ reason: 'Orçamento aprovado' }),
    )
  })
})
