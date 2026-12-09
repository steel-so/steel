import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { gridRecordColumns } from '@/app/_components/crm/records/crm-grid-columns'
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

describe('gridRecordColumns', () => {
  it('formats cells by kind and sorts by the underlying value', () => {
    const cols = gridRecordColumns<Item>(COLUMNS, LOOKUPS)
    const score = cols.find((c) => c.key === 'score')
    const owner = cols.find((c) => c.key === 'ownerId')
    expect(score?.sortValue?.(ITEMS[0])).toBe(1500)
    expect(score?.sortValue?.(ITEMS[1])).toBeNull()
    expect(owner?.sortValue?.(ITEMS[0])).toBe('Ana Souza')
    const due = cols.find((c) => c.key === 'dueAt')?.sortValue?.(ITEMS[0])
    expect(due).toBeInstanceOf(Date)
    expect((due as Date).getDate()).toBe(5)
  })
})

describe('<CrmResourceTable />', () => {
  it('renders the grid columns read-only', () => {
    renderTable()
    expect(screen.getByText('Tipo A')).toBeInTheDocument()
    expect(screen.getByText('Ana Souza')).toBeInTheDocument()
    expect(screen.getByText('Sim')).toBeInTheDocument()
    expect(screen.getByText('Não')).toBeInTheDocument()
    expect(screen.getByText((1500).toLocaleString('pt-BR'))).toBeInTheDocument()
  })

  it('shows only the listed keys but still searches every column', () => {
    renderTable({ listKeys: ['title', 'ownerId'] })
    expect(screen.queryByText('Tipo A')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Pontos' })).toBeNull()
    fireEvent.change(screen.getByLabelText('Buscar itens…'), {
      target: { value: 'tipo a' },
    })
    expect(screen.getByText('Alfa')).toBeInTheDocument()
    expect(screen.queryByText('Beta')).toBeNull()
  })

  it('searches the displayed values, including relation names', () => {
    renderTable()
    fireEvent.change(screen.getByLabelText('Buscar itens…'), {
      target: { value: 'souza' },
    })
    expect(screen.getByText('Alfa')).toBeInTheDocument()
    expect(screen.queryByText('Beta')).toBeNull()
  })

  it('opens the record panel when a row is clicked', () => {
    renderTable({ panel: {} })
    expect(screen.queryByLabelText('Painel do registro')).toBeNull()
    fireEvent.click(screen.getByText('Beta'))
    expect(screen.getByLabelText('Painel do registro')).toHaveTextContent(
      'item i2',
    )
  })

  it('hands the row to onOpen when there is no panel', () => {
    const onOpen = vi.fn()
    renderTable({ onOpen })
    fireEvent.click(screen.getByText('Alfa'))
    expect(onOpen).toHaveBeenCalledWith(ITEMS[0])
    expect(screen.queryByLabelText('Painel do registro')).toBeNull()
  })

  it('creates a record from the dialog and reports it', async () => {
    const created = { ...ITEMS[1], id: 'i3', title: 'Gama' }
    const spy = mockFetch([
      { method: 'POST', match: '/crm/things', data: created },
    ])
    const onCreated = vi.fn()
    renderTable({ newLabel: 'Novo item', onCreated })
    fireEvent.click(screen.getByRole('button', { name: 'Novo item' }))
    const dialog = within(await screen.findByRole('dialog'))
    fireEvent.change(dialog.getByLabelText('Título'), {
      target: { value: 'Gama' },
    })
    fireEvent.click(await dialog.findByRole('button', { name: 'Criar' }))
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(created))
    expect(fetchBody(spy, '/crm/things')).toEqual({
      title: 'Gama',
      active: false,
    })
    expect(await screen.findByText('Gama')).toBeInTheDocument()
  })

  it('renames a record from its row menu', async () => {
    const spy = mockFetch([
      {
        method: 'PATCH',
        match: '/crm/things/i1',
        data: { ...ITEMS[0], title: 'Alfa 2' },
      },
    ])
    renderTable({ renameField: 'title', onOpen: vi.fn() })
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Alfa' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Renomear' }))
    const dialog = within(await screen.findByRole('dialog'))
    const input = dialog.getByLabelText('Nome do item')
    expect(input).toHaveValue('Alfa')
    fireEvent.change(input, { target: { value: '  Alfa 2 ' } })
    fireEvent.click(dialog.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('Alfa 2')).toBeInTheDocument()
    expect(fetchBody(spy, '/crm/things/i1', 'PATCH')).toEqual({
      title: 'Alfa 2',
    })
  })

  it('sends the createExtra widget value in the POST payload', async () => {
    const spy = mockFetch([
      { method: 'POST', match: '/crm/things', data: { ...ITEMS[1], id: 'i3' } },
    ])
    renderTable({
      newLabel: 'Novo item',
      createExtra: {
        key: 'tags',
        label: 'Etiquetas',
        render: ({ onChange }) => (
          <button type='button' onClick={() => onChange(['x'])}>
            Escolher etiqueta
          </button>
        ),
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Novo item' }))
    const dialog = within(await screen.findByRole('dialog'))
    fireEvent.change(dialog.getByLabelText('Título'), {
      target: { value: 'Gama' },
    })
    fireEvent.click(dialog.getByRole('button', { name: 'Escolher etiqueta' }))
    fireEvent.click(await dialog.findByRole('button', { name: 'Criar' }))
    await waitFor(() =>
      expect(fetchBody(spy, '/crm/things')).toEqual({
        title: 'Gama',
        active: false,
        tags: ['x'],
      }),
    )
  })

  it('narrows the rows with rowFilter', () => {
    renderTable({ rowFilter: (row) => row.active })
    expect(screen.getByText('Alfa')).toBeInTheDocument()
    expect(screen.queryByText('Beta')).toBeNull()
  })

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
