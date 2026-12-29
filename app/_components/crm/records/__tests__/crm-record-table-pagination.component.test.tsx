import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CrmRecordTable,
  type RecordColumn,
} from '@/app/_components/crm/records/crm-record-table'
import '@/src/__tests__/helpers/dom-matchers'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))

type Row = { id: string; name: string }

const columns: RecordColumn<Row>[] = [
  { key: 'name', header: 'Nome', cell: (row) => row.name },
]

const makeRows = (count: number): Row[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `id-${index + 1}`,
    name: `Registro ${String(index + 1).padStart(3, '0')}`,
  }))

type Props = Parameters<typeof CrmRecordTable<Row>>[0]

function buildProps(overrides: Partial<Props> = {}): Props {
  const rows = overrides.rows ?? makeRows(60)
  return {
    title: 'Leads',
    total: rows.length,
    rows,
    columns,
    onSelect: vi.fn(),
    search: '',
    onSearch: vi.fn(),
    searchPlaceholder: 'Buscar…',
    isLoading: false,
    emptyLabel: 'Nada aqui.',
    checked: new Set<string>(),
    onCheckedChange: vi.fn(),
    ...overrides,
  }
}

beforeEach(() => {
  window.localStorage.clear()
  Element.prototype.hasPointerCapture = () => false
  Element.prototype.setPointerCapture = () => undefined
  Element.prototype.releasePointerCapture = () => undefined
  Element.prototype.scrollIntoView = () => undefined
})

describe('CrmRecordTable pagination', () => {
  it('selects only the current page with the header checkbox', () => {
    const onCheckedChange = vi.fn()
    const props = buildProps({
      checked: new Set(['id-60']),
      onCheckedChange,
    })
    render(<CrmRecordTable {...props} />)
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Selecionar todos da página' }),
    )
    const next = onCheckedChange.mock.calls[0][0] as Set<string>
    expect(next.size).toBe(26)
    expect(next.has('id-1')).toBe(true)
    expect(next.has('id-25')).toBe(true)
    expect(next.has('id-26')).toBe(false)
    expect(next.has('id-60')).toBe(true)
  })
})
