import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { leadProgress } from '@/app/_components/crm/records/crm-lead-temperature'
import {
  CrmRecordTable,
  type RecordColumn,
  sortRecords,
} from '@/app/_components/crm/records/crm-record-table'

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
    expect(leadProgress('LOST')).toBe(100)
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
})
