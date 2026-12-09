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

const dataRows = () => screen.getAllByText(/^Registro \d{3}$/)

beforeEach(() => {
  window.localStorage.clear()
  Element.prototype.hasPointerCapture = () => false
  Element.prototype.setPointerCapture = () => undefined
  Element.prototype.releasePointerCapture = () => undefined
  Element.prototype.scrollIntoView = () => undefined
})

describe('CrmRecordTable pagination', () => {
  it('shows 25 rows per page and pages forward and back', () => {
    render(<CrmRecordTable {...buildProps()} />)
    expect(dataRows()).toHaveLength(25)
    expect(screen.getByText('Registro 001')).toBeInTheDocument()
    expect(screen.getByText('Página 1 de 3')).toBeInTheDocument()

    const first = screen.getByRole('button', { name: 'Primeira página' })
    const previous = screen.getByRole('button', { name: 'Página anterior' })
    const next = screen.getByRole('button', { name: 'Próxima página' })
    const last = screen.getByRole('button', { name: 'Última página' })
    expect((first as HTMLButtonElement).disabled).toBe(true)
    expect((previous as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(next)
    expect(screen.getByText('Página 2 de 3')).toBeInTheDocument()
    expect(screen.getByText('Registro 026')).toBeInTheDocument()
    expect(screen.queryByText('Registro 001')).toBeNull()

    fireEvent.click(last)
    expect(screen.getByText('Página 3 de 3')).toBeInTheDocument()
    expect(dataRows()).toHaveLength(10)
    expect((next as HTMLButtonElement).disabled).toBe(true)
    expect((last as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(previous)
    expect(screen.getByText('Página 2 de 3')).toBeInTheDocument()
    fireEvent.click(first)
    expect(screen.getByText('Página 1 de 3')).toBeInTheDocument()
  })

  it('changes the page size and remembers it per table', async () => {
    const { unmount } = render(<CrmRecordTable {...buildProps()} />)
    fireEvent.keyDown(
      screen.getByRole('combobox', { name: 'Linhas por página' }),
      {
        key: 'Enter',
      },
    )
    fireEvent.click(await screen.findByRole('option', { name: '50' }))
    expect(dataRows()).toHaveLength(50)
    expect(screen.getByText('Página 1 de 2')).toBeInTheDocument()
    expect(window.localStorage.getItem('crm-table-page-size:Leads')).toBe('50')
    unmount()

    render(<CrmRecordTable {...buildProps()} />)
    expect(await screen.findAllByText(/^Registro \d{3}$/)).toHaveLength(50)
  })

  it('goes back to page 1 when the search changes', () => {
    const props = buildProps()
    const { rerender } = render(<CrmRecordTable {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    expect(screen.getByText('Página 2 de 3')).toBeInTheDocument()

    rerender(
      <CrmRecordTable
        {...props}
        search='regis'
        rows={makeRows(40)}
        total={40}
      />,
    )
    expect(screen.getByText('Página 1 de 2')).toBeInTheDocument()
    expect(screen.getByText('Registro 001')).toBeInTheDocument()
  })

  it('clamps to the last page when the rows shrink', () => {
    const props = buildProps()
    const { rerender } = render(<CrmRecordTable {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Última página' }))
    expect(screen.getByText('Página 3 de 3')).toBeInTheDocument()

    rerender(<CrmRecordTable {...props} rows={makeRows(30)} total={30} />)
    expect(screen.getByText(/^Página \d de 2$/)).toBeInTheDocument()
    expect(dataRows().length).toBeGreaterThan(0)
  })

  it('hides the footer when the rows fit the smallest page size', () => {
    render(<CrmRecordTable {...buildProps({ rows: makeRows(10) })} />)
    expect(dataRows()).toHaveLength(10)
    expect(screen.queryByText(/^Página \d+ de \d+$/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Próxima página' })).toBeNull()
  })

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

  it('shows the selection count across pages', () => {
    render(
      <CrmRecordTable
        {...buildProps({ checked: new Set(['id-1', 'id-60']) })}
      />,
    )
    expect(screen.getByText(/selecionado\(s\)/)).toHaveTextContent(
      '2 de 60 selecionado(s)',
    )
  })
})
