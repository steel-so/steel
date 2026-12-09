import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { leadProgress } from '@/app/_components/crm/records/crm-lead-temperature'
import {
  CrmRecordTable,
  type RecordColumn,
  sortRecords,
} from '@/app/_components/crm/records/crm-record-table'
import { mockFetch } from '@/src/__tests__/component-utils'

const notify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))

type Row = { id: string; name: string; score: number }

const columns: RecordColumn<Row>[] = [
  { key: 'name', header: 'Nome', cell: (row) => row.name },
  {
    key: 'temperature',
    header: 'Temperatura',
    cell: (row) => (row.score >= 70 ? 'Quente' : 'Frio'),
  },
]

const rows: Row[] = [
  { id: 'a', name: 'Ana', score: 85 },
  { id: 'b', name: 'Bia', score: 10 },
]

function renderTable(
  overrides: Partial<Parameters<typeof CrmRecordTable<Row>>[0]> = {},
) {
  const props = {
    title: 'Leads',
    total: rows.length,
    rows,
    columns,
    onSelect: vi.fn(),
    search: '',
    onSearch: vi.fn(),
    searchPlaceholder: 'Buscar leads…',
    isLoading: false,
    emptyLabel: 'Nenhum lead encontrado.',
    checked: new Set<string>(),
    onCheckedChange: vi.fn(),
    ...overrides,
  }
  render(<CrmRecordTable {...props} />)
  return props
}

describe('lead progress helper', () => {
  it('derives pipeline progress from the stage', () => {
    expect(leadProgress('RECEIVED')).toBe(0)
    expect(leadProgress('QUALIFIED')).toBe(11)
    expect(leadProgress('AWAITING_APPROVAL')).toBe(78)
    expect(leadProgress('WON')).toBe(100)
    expect(leadProgress('LOST')).toBeNull()
  })
})

describe('CrmRecordTable', () => {
  it('renders a row per record with its temperature', () => {
    renderTable()
    expect(screen.getByText('Ana')).toBeTruthy()
    expect(screen.getByText('Quente')).toBeTruthy()
    expect(screen.getByText('Frio')).toBeTruthy()
  })

  it('selects a record when its row is clicked', () => {
    const props = renderTable()
    fireEvent.click(screen.getByText('Bia'))
    expect(props.onSelect).toHaveBeenCalledWith('b')
  })

  it('shows the empty label when there are no rows', () => {
    renderTable({ rows: [], total: 0 })
    expect(screen.getByText('Nenhum lead encontrado.')).toBeTruthy()
  })

  it('sorts by a column header and by the Ordenar popover', async () => {
    const sortable: RecordColumn<Row>[] = [
      {
        key: 'name',
        header: 'Nome',
        cell: (row) => row.name,
        sortValue: (row) => row.name,
      },
      {
        key: 'score',
        header: 'Pontos',
        cell: (row) => `${row.score} pts`,
        sortValue: (row) => row.score,
      },
    ]
    renderTable({
      columns: sortable,
      rows: [
        { id: 'c', name: 'Cris', score: 5 },
        { id: 'a', name: 'Ana', score: 100 },
        { id: 'b', name: 'Bia', score: 20 },
      ],
    })
    const names = () =>
      screen.getAllByText(/^(Ana|Bia|Cris)$/).map((el) => el.textContent)

    expect(names()).toEqual(['Cris', 'Ana', 'Bia'])

    fireEvent.click(screen.getByRole('button', { name: 'Nome' }))
    expect(names()).toEqual(['Ana', 'Bia', 'Cris'])

    fireEvent.click(screen.getByRole('button', { name: 'Nome' }))
    expect(names()).toEqual(['Cris', 'Bia', 'Ana'])

    fireEvent.click(screen.getByRole('button', { name: 'Nome' }))
    expect(names()).toEqual(['Cris', 'Ana', 'Bia'])

    fireEvent.click(screen.getByRole('button', { name: /^Ordenar/ }))
    const dialog = within(await screen.findByRole('dialog'))
    fireEvent.click(dialog.getByRole('button', { name: 'Pontos' }))
    fireEvent.click(dialog.getByRole('button', { name: 'Decrescente' }))
    expect(names()).toEqual(['Ana', 'Bia', 'Cris'])
  })

  it('sorts numbers numerically and leaves empty values last', () => {
    const column: RecordColumn<Row> = {
      key: 'score',
      header: 'Pontos',
      cell: (row) => row.score,
      sortValue: (row) => (row.score === 0 ? null : row.score),
    }
    const data: Row[] = [
      { id: 'a', name: 'A', score: 0 },
      { id: 'b', name: 'B', score: 10 },
      { id: 'c', name: 'C', score: 9 },
    ]

    expect(sortRecords(data, column, 'asc').map((r) => r.id)).toEqual([
      'c',
      'b',
      'a',
    ])
    expect(sortRecords(data, column, 'desc').map((r) => r.id)).toEqual([
      'b',
      'c',
      'a',
    ])
  })

  describe('selection bar', () => {
    const bulkDelete = (onDeleted = vi.fn()) => ({
      workspaceId: 'ws_1',
      resource: 'leads',
      noun: { singular: 'lead', plural: 'leads' },
      onDeleted,
    })

    it('stays hidden until a row is selected', () => {
      renderTable({ bulkDelete: bulkDelete() })
      expect(screen.queryByRole('toolbar')).toBeNull()
    })

    it('shows the count and clears the selection', () => {
      const props = renderTable({
        bulkDelete: bulkDelete(),
        checked: new Set(['a', 'b']),
      })
      const bar = within(screen.getByRole('toolbar'))
      expect(bar.getByText('2 leads selecionados')).toBeTruthy()
      fireEvent.click(bar.getByRole('button', { name: 'Limpar seleção' }))
      expect(props.onCheckedChange).toHaveBeenCalledWith(new Set())
    })

    it('deletes the selected rows after confirming', async () => {
      const spy = mockFetch([
        { method: 'DELETE', match: '/crm/leads/a', data: null },
        { method: 'DELETE', match: '/crm/leads/b', data: null },
      ])
      const onDeleted = vi.fn()
      const props = renderTable({
        bulkDelete: bulkDelete(onDeleted),
        checked: new Set(['a', 'b']),
      })
      fireEvent.click(
        within(screen.getByRole('toolbar')).getByRole('button', {
          name: 'Excluir',
        }),
      )
      const dialog = within(await screen.findByRole('alertdialog'))
      expect(dialog.getByText('Excluir 2 leads?')).toBeTruthy()
      expect(spy).not.toHaveBeenCalled()
      fireEvent.click(dialog.getByRole('button', { name: 'Excluir' }))

      await waitFor(() => expect(onDeleted).toHaveBeenCalled())
      const urls = spy.mock.calls.map(([url]) => String(url)).sort()
      expect(urls).toEqual([
        '/api/workspaces/ws_1/crm/leads/a',
        '/api/workspaces/ws_1/crm/leads/b',
      ])
      expect(props.onCheckedChange).toHaveBeenLastCalledWith(new Set())
      expect(notify.success).toHaveBeenCalledWith('Excluídos: 2 leads')
    })

    it('keeps failed rows selected and reports the error', async () => {
      mockFetch([
        { method: 'DELETE', match: '/crm/leads/a', data: null },
        {
          method: 'DELETE',
          match: '/crm/leads/b',
          status: 403,
          error: 'Sem permissão',
        },
      ])
      const props = renderTable({
        bulkDelete: bulkDelete(),
        checked: new Set(['a', 'b']),
      })
      fireEvent.click(
        within(screen.getByRole('toolbar')).getByRole('button', {
          name: 'Excluir',
        }),
      )
      const dialog = within(await screen.findByRole('alertdialog'))
      fireEvent.click(dialog.getByRole('button', { name: 'Excluir' }))

      await waitFor(() => expect(notify.error).toHaveBeenCalled())
      expect(props.onCheckedChange).toHaveBeenLastCalledWith(new Set(['b']))
    })
  })
})
