import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TableNoResults } from '../table-no-results'
import { useTableView } from '../use-table-view'

describe('<TableNoResults />', () => {
  it('shows the message and clears on "Limpar filtros"', () => {
    const onClear = vi.fn()
    render(<TableNoResults onClear={onClear} />)

    expect(
      screen.getByText('Nenhum resultado para a busca ou filtros'),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(onClear).toHaveBeenCalledTimes(1)
  })
})

describe('useTableView noResults', () => {
  const rows = [{ name: 'Alpha' }, { name: 'Beta' }]
  const columns = [
    { key: 'name', label: 'Nome', value: (r: { name: string }) => r.name },
  ]

  it('flags a search that matches nothing and clears it', () => {
    const { result } = renderHook(() =>
      useTableView(rows, columns, (r) => r.name),
    )
    expect(result.current.noResults).toBe(false)

    act(() => result.current.setSearch('zzz'))
    expect(result.current.noResults).toBe(true)

    act(() => result.current.clearSearch())
    expect(result.current.noResults).toBe(false)
    expect(result.current.view).toHaveLength(2)
  })

  it('does not flag an empty list', () => {
    const { result } = renderHook(() =>
      useTableView([] as typeof rows, columns, (r) => r.name),
    )
    act(() => result.current.setSearch('zzz'))
    expect(result.current.noResults).toBe(false)
  })
})
