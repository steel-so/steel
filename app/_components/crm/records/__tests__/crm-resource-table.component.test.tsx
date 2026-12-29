import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { CrmResourceTable } from '@/app/_components/crm/records/crm-resource-table'
import type { GridColumn } from '@/app/_components/crm/table/grid'
import { fetchBody, mockFetch } from '@/src/__tests__/component-utils'
import '@/src/__tests__/helpers/dom-matchers'
import type { Lookups } from '@/src/hooks/use-crm-workspace-lookups'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))
vi.mock('@/app/_components/crm/table/record-panel', () => ({
  RecordPanel: (props: { record: { id: string }; title: string }) => (
    <aside aria-label='Painel do registro'>
      {props.title} {props.record.id}
    </aside>
  ),
}))

type Item = {
  id: string
  title: string
  kind: string | null
  score: number | null
  active: boolean
  ownerId: string | null
  dueAt: string | null
}

const KINDS = [
  'users',
  'companies',
  'people',
  'opportunities',
  'pipelines',
  'stages',
  'products',
] as const
const LOOKUPS = {
  maps: Object.fromEntries(
    KINDS.map((kind) => [kind, kind === 'users' ? { u1: 'Ana Souza' } : {}]),
  ),
  options: Object.fromEntries(KINDS.map((kind) => [kind, []])),
} as unknown as Lookups

const COLUMNS: GridColumn[] = [
  {
    key: 'title',
    header: 'Título',
    kind: 'text',
    required: true,
    primary: true,
  },
  {
    key: 'kind',
    header: 'Tipo',
    kind: 'select',
    options: [{ value: 'A', label: 'Tipo A' }],
    optionStyles: { A: 'bg-blue-500/15' },
  },
  { key: 'score', header: 'Pontos', kind: 'number' },
  { key: 'active', header: 'Ativo', kind: 'boolean' },
  { key: 'ownerId', header: 'Dono', kind: 'relation', relationKind: 'users' },
  { key: 'dueAt', header: 'Vence em', kind: 'date', dateOnly: true },
]

const ITEMS: Item[] = [
  {
    id: 'i1',
    title: 'Alfa',
    kind: 'A',
    score: 1500,
    active: true,
    ownerId: 'u1',
    dueAt: '2026-03-05',
  },
  {
    id: 'i2',
    title: 'Beta',
    kind: null,
    score: null,
    active: false,
    ownerId: null,
    dueAt: null,
  },
]

function renderTable(
  extra: Partial<Parameters<typeof CrmResourceTable<Item>>[0]> = {},
) {
  const props = {
    workspaceId: 'ws_1',
    slug: 'acme',
    resource: 'things',
    title: 'Itens',
    noun: { singular: 'item', plural: 'itens' },
    columns: COLUMNS,
    lookups: LOOKUPS,
    items: ITEMS,
    isLoading: false,
    refetch: vi.fn(),
    searchPlaceholder: 'Buscar itens…',
    emptyLabel: 'Nenhum item.',
    ...extra,
  }
  render(<CrmResourceTable {...props} />)
  return props
}

describe('<CrmResourceTable />', () => {
  it('gates alternateView patches with beforePatch', async () => {
    const spy = mockFetch([
      {
        method: 'PATCH',
        match: '/crm/things/i1',
        data: { ...ITEMS[0], kind: 'B' },
      },
    ])
    const beforePatch = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockImplementationOnce(async (_id, fields) => ({ ...fields, extra: 1 }))
    renderTable({
      beforePatch,
      alternateView: ({ rows, patch }) => (
        <button type='button' onClick={() => patch('i1', { kind: 'B' })}>
          Mover {rows.length}
        </button>
      ),
    })
    const move = screen.getByRole('button', { name: 'Mover 2' })

    fireEvent.click(move)
    await waitFor(() => expect(beforePatch).toHaveBeenCalledTimes(1))
    expect(spy).not.toHaveBeenCalled()

    fireEvent.click(move)
    await waitFor(() =>
      expect(fetchBody(spy, '/crm/things/i1', 'PATCH')).toEqual({
        kind: 'B',
        extra: 1,
      }),
    )
  })
})
