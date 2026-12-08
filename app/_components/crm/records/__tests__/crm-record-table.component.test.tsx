import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { leadProgress } from '@/app/_components/crm/records/crm-lead-temperature'
import {
  CrmRecordTable,
  type RecordColumn,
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
})
