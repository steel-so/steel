import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { PagedTableFooter } from '../table-pagination'
import { usePagedTableView, useTablePagination } from '../use-table-pagination'

const makeRows = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `row-${index}` }))

function PagedList({ count }: { count: number }) {
  const pager = useTablePagination(makeRows(count), 'test-list')
  return (
    <div>
      <ul>
        {pager.pageRows.map((row) => (
          <li key={row.id}>{row.id}</li>
        ))}
      </ul>
      <PagedTableFooter pagination={pager} />
    </div>
  )
}

describe('useTablePagination', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('pages 25 rows at a time and hides the footer for short lists', () => {
    const rows = makeRows(60)
    const { result } = renderHook(() => useTablePagination(rows, 'test-a'))
    expect(result.current.pageRows).toHaveLength(25)
    expect(result.current.pageCount).toBe(3)
    expect(result.current.show).toBe(true)

    act(() => result.current.onPageChange(2))
    expect(result.current.pageRows).toHaveLength(10)

    const short = makeRows(10)
    const { result: shortResult } = renderHook(() =>
      useTablePagination(short, 'test-b'),
    )
    expect(shortResult.current.show).toBe(false)
  })

  it('goes back to the first page when the reset key changes', () => {
    const rows = makeRows(60)
    const { result, rerender } = renderHook(
      ({ key }) => useTablePagination(rows, 'test-c', key),
      { initialProps: { key: 'a' } },
    )
    act(() => result.current.onPageChange(2))
    expect(result.current.pageIndex).toBe(2)
    rerender({ key: 'b' })
    expect(result.current.pageIndex).toBe(0)
  })

  it('remembers the chosen page size per storage key', () => {
    const rows = makeRows(60)
    const { result } = renderHook(() => useTablePagination(rows, 'test-d'))
    act(() => result.current.onPageSizeChange(50))
    expect(result.current.pageRows).toHaveLength(50)
    expect(window.localStorage.getItem('crm-table-page-size:test-d')).toBe('50')
    const { result: again } = renderHook(() =>
      useTablePagination(rows, 'test-d'),
    )
    expect(again.current.pageSize).toBe(50)
  })

  it('resets the page on search or sort through usePagedTableView', () => {
    const rows = makeRows(60)
    const { result, rerender } = renderHook(
      ({ search }) =>
        usePagedTableView({ view: rows, search, sort: null }, 'test-e'),
      { initialProps: { search: '' } },
    )
    act(() => result.current.onPageChange(1))
    expect(result.current.pageIndex).toBe(1)
    rerender({ search: 'row' })
    expect(result.current.pageIndex).toBe(0)
  })
})

describe('<PagedTableFooter />', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('renders nothing for a short list', () => {
    render(<PagedList count={5} />)
    expect(screen.queryByText(/Página 1 de/)).toBeNull()
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
  })

  it('walks through the pages with the pt-BR controls', () => {
    render(<PagedList count={60} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(25)
    expect(screen.getByText('Página 1 de 3')).toBeTruthy()

    const previous = screen.getByRole('button', {
      name: 'Página anterior',
    }) as HTMLButtonElement
    expect(previous.disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    expect(screen.getByText('Página 2 de 3')).toBeTruthy()
    expect(screen.getByText('row-25')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Última página' }))
    expect(screen.getByText('Página 3 de 3')).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(10)
    const next = screen.getByRole('button', {
      name: 'Próxima página',
    }) as HTMLButtonElement
    expect(next.disabled).toBe(true)
  })
})
