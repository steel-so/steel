import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  leadProgress,
  leadTemperature,
} from '@/app/_components/crm/records/crm-lead-temperature'
import {
  CrmRecordTable,
  LeadTemperatureCell,
  type RecordColumn,
} from '@/app/_components/crm/records/crm-record-table'

type Row = { id: string; name: string; score: number }

const columns: RecordColumn<Row>[] = [
  { key: 'name', header: 'Nome', cell: (row) => row.name },
  {
    key: 'temperature',
    header: 'Temperatura',
    cell: (row) => <LeadTemperatureCell score={row.score} />,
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

describe('lead temperature helpers', () => {
  it('maps the 0-100 score to cold, warm and hot', () => {
    expect(leadTemperature(0)).toBe('cold')
    expect(leadTemperature(39)).toBe('cold')
    expect(leadTemperature(40)).toBe('warm')
    expect(leadTemperature(70)).toBe('hot')
    expect(leadTemperature(250)).toBe('hot')
  })

  it('derives pipeline progress from the stage', () => {
    expect(leadProgress('RECEIVED')).toBe(0)
    expect(leadProgress('QUALIFIED')).toBe(40)
    expect(leadProgress('CLOSED')).toBe(100)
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
