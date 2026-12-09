import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { nextSort, type TableSort, TableToolbar } from '../table-toolbar'

const SORT_OPTIONS = [
  { key: 'name', label: 'Nome' },
  { key: 'age', label: 'Idade' },
]

function Harness({ onSort }: { onSort: (next: TableSort | null) => void }) {
  const [sort, setSort] = useState<TableSort | null>(null)
  return (
    <TableToolbar
      title='Pessoas'
      count={3}
      search=''
      onSearch={vi.fn()}
      searchPlaceholder='Buscar pessoas…'
      sortOptions={SORT_OPTIONS}
      sort={sort}
      onSortChange={(next) => {
        setSort(next)
        onSort(next)
      }}
    />
  )
}

describe('<TableToolbar />', () => {
  it('shows the title, its count and the search input', () => {
    render(<Harness onSort={vi.fn()} />)

    expect(screen.getByText('Pessoas')).toBeTruthy()
    expect(screen.getByText('3')).toBeTruthy()
    expect(screen.getByLabelText('Buscar pessoas…')).toBeTruthy()
  })

  it('picks a column, flips the direction and clears from the sort popover', async () => {
    const onSort = vi.fn()
    render(<Harness onSort={onSort} />)

    fireEvent.click(screen.getByRole('button', { name: /^Ordenar/ }))
    const dialog = within(await screen.findByRole('dialog'))

    fireEvent.click(dialog.getByRole('button', { name: 'Idade' }))
    expect(onSort).toHaveBeenLastCalledWith({ key: 'age', direction: 'asc' })

    fireEvent.click(dialog.getByRole('button', { name: 'Decrescente' }))
    expect(onSort).toHaveBeenLastCalledWith({ key: 'age', direction: 'desc' })

    fireEvent.click(dialog.getByRole('button', { name: 'Limpar' }))
    expect(onSort).toHaveBeenLastCalledWith(null)
  })

  it('hides Filtrar and Ordenar when there is nothing to filter or sort', () => {
    render(
      <TableToolbar search='' onSearch={vi.fn()} searchPlaceholder='Buscar…' />,
    )

    expect(screen.queryByRole('button', { name: /Filtrar/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Ordenar/ })).toBeNull()
  })

  it('labels the filter button and counts the active filters', async () => {
    render(
      <TableToolbar
        search=''
        onSearch={vi.fn()}
        searchPlaceholder='Buscar…'
        filters={<p>Opções de filtro</p>}
        activeFilters={2}
        anchors={{ filter: { 'data-tour': 'leads-filter' } }}
      />,
    )

    const button = screen.getByRole('button', { name: 'Filtrar' })
    expect(button.textContent).toContain('2')
    expect(button.getAttribute('data-tour')).toBe('leads-filter')

    fireEvent.click(button)
    expect(await screen.findByText('Opções de filtro')).toBeTruthy()
  })
})

describe('nextSort', () => {
  it('cycles ascending, descending and unsorted for a column', () => {
    const asc = nextSort(null, 'name')
    expect(asc).toEqual({ key: 'name', direction: 'asc' })
    const desc = nextSort(asc, 'name')
    expect(desc).toEqual({ key: 'name', direction: 'desc' })
    expect(nextSort(desc, 'name')).toBeNull()
    expect(nextSort(desc, 'age')).toEqual({ key: 'age', direction: 'asc' })
  })
})
