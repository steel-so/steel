import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GridColumn } from '@/app/_components/crm/table/grid'
import { fetchBody, mockFetch } from '@/src/__tests__/component-utils'
import type { Lookups } from '@/src/hooks/use-crm-workspace-lookups'
import { DataTable } from '../data-table'

vi.mock('@/lib/notify', () => ({
  notify: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/crm/opportunities',
}))

const LOOKUPS: Lookups = {
  maps: {
    users: {},
    companies: {},
    people: {},
    opportunities: {},
    pipelines: {},
    stages: {},
    products: {},
  },
  options: {
    users: [],
    companies: [],
    people: [],
    opportunities: [],
    pipelines: [],
    stages: [],
    products: [],
  },
}

const COLUMNS: GridColumn[] = [
  { key: 'name', header: 'Nome', kind: 'text', required: true, primary: true },
]

function renderTable(
  beforePatch: (
    id: string,
    fields: Record<string, unknown>,
  ) => Promise<Record<string, unknown> | null>,
  refetch = vi.fn(),
) {
  render(
    <DataTable
      columns={COLUMNS}
      data={[{ id: 'o1', name: 'Plano Pro' }]}
      workspaceId='ws1'
      slug='acme'
      resource='opportunities'
      createTitle='oportunidade'
      lookups={LOOKUPS}
      refetch={refetch}
      beforePatch={beforePatch}
    />,
  )
  return { refetch }
}

function editName(value: string) {
  fireEvent.click(screen.getByText('Plano Pro'))
  const input = screen.getByDisplayValue('Plano Pro')
  fireEvent.change(input, { target: { value } })
  fireEvent.keyDown(input, { key: 'Enter' })
}

describe('<DataTable /> beforePatch gate', () => {
  beforeEach(() => window.localStorage.clear())

  it('sends the fields the gate resolves to', async () => {
    const fetchSpy = mockFetch([
      { method: 'PATCH', match: '/crm/opportunities/o1', data: { id: 'o1' } },
    ])
    renderTable(async (_id, fields) => ({ ...fields, lossReason: 'PRICE' }))

    editName('Plano Max')

    await waitFor(() =>
      expect(fetchBody(fetchSpy, '/crm/opportunities/o1', 'PATCH')).toEqual({
        name: 'Plano Max',
        lossReason: 'PRICE',
      }),
    )
  })

  it('cancels the edit when the gate resolves to null', async () => {
    const fetchSpy = mockFetch([
      { method: 'PATCH', match: '/crm/opportunities/o1', data: { id: 'o1' } },
    ])
    const { refetch } = renderTable(async () => null)

    editName('Plano Max')

    await waitFor(() => expect(refetch).toHaveBeenCalled())
    expect(
      fetchBody(fetchSpy, '/crm/opportunities/o1', 'PATCH'),
    ).toBeUndefined()
  })
})
