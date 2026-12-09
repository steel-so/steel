import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  CrmRecordTable,
  type RecordColumn,
} from '@/app/_components/crm/records/crm-record-table'
import { mockFetch } from '@/src/__tests__/component-utils'
import '@/src/__tests__/helpers/dom-matchers'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))

type Row = { id: string; title: string }

const columns: RecordColumn<Row>[] = [
  { key: 'title', header: 'Título', cell: (row) => row.title },
]
const rows: Row[] = [
  { id: 'a', title: 'Alfa' },
  { id: 'b', title: 'Beta' },
]

function renderTable(
  overrides: Partial<Parameters<typeof CrmRecordTable<Row>>[0]> = {},
) {
  const props = {
    title: 'Itens',
    total: rows.length,
    rows,
    columns,
    search: '',
    onSearch: vi.fn(),
    searchPlaceholder: 'Buscar itens…',
    isLoading: false,
    emptyLabel: 'Nenhum item.',
    rowLabel: (row: Row) => row.title,
    ...overrides,
  }
  render(<CrmRecordTable {...props} />)
  return props
}

describe('CrmRecordTable hosting other screens', () => {
  it('hands the whole row to onOpen on click and on Enter', () => {
    const onOpen = vi.fn()
    renderTable({ onOpen })
    fireEvent.click(screen.getByText('Beta'))
    expect(onOpen).toHaveBeenCalledWith(rows[1])
    fireEvent.keyDown(screen.getByText('Alfa').closest('tr') as HTMLElement, {
      key: 'Enter',
    })
    expect(onOpen).toHaveBeenLastCalledWith(rows[0])
  })

  it('prefers onOpen over onSelect', () => {
    const onOpen = vi.fn()
    const onSelect = vi.fn()
    renderTable({ onOpen, onSelect })
    fireEvent.click(screen.getByText('Alfa'))
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('leaves rows inert without onOpen or onSelect', () => {
    renderTable()
    const row = screen.getByText('Alfa').closest('tr') as HTMLElement
    expect(row.className).not.toContain('cursor-pointer')
    expect(row).not.toHaveAttribute('tabindex')
  })

  it('has no checkbox column without selection props', () => {
    renderTable()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('shows a checkbox named after rowLabel when selectable', () => {
    renderTable({ checked: new Set(), onCheckedChange: vi.fn() })
    expect(
      screen.getByRole('checkbox', { name: 'Selecionar Alfa' }),
    ).toBeTruthy()
  })

  it('runs a row action without opening the row', async () => {
    const onOpen = vi.fn()
    const run = vi.fn()
    renderTable({
      onOpen,
      rowActions: () => [{ key: 'dup', label: 'Duplicar', onSelect: run }],
    })
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Beta' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Duplicar' }))
    expect(run).toHaveBeenCalledWith(rows[1])
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('deletes one row from its menu after confirming', async () => {
    const spy = mockFetch([
      { method: 'DELETE', match: '/crm/things/a', data: null },
    ])
    const onDeleted = vi.fn()
    renderTable({
      checked: new Set(),
      onCheckedChange: vi.fn(),
      bulkDelete: {
        workspaceId: 'ws_1',
        resource: 'things',
        noun: { singular: 'item', plural: 'itens' },
        rowDelete: true,
        onDeleted,
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Alfa' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Excluir' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    expect(dialog.getByText('Excluir item?')).toBeTruthy()
    fireEvent.click(dialog.getByRole('button', { name: 'Excluir' }))
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1))
    expect(
      spy.mock.calls.filter(([, init]) => init?.method === 'DELETE'),
    ).toHaveLength(1)
  })

  it('replaces the new button with the primary slot', () => {
    renderTable({
      onNew: vi.fn(),
      newLabel: 'Novo item',
      primary: <button type='button'>Criar com modelo</button>,
    })
    expect(
      screen.getByRole('button', { name: 'Criar com modelo' }),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Novo item' })).toBeNull()
  })

  it('renders the emptyState slot instead of the empty label', () => {
    renderTable({
      rows: [],
      total: 0,
      emptyState: <p>Comece criando um item</p>,
    })
    expect(screen.getByText('Comece criando um item')).toBeTruthy()
    expect(screen.queryByText('Nenhum item.')).toBeNull()
  })

  it('renders the alternate view in place of the table', () => {
    renderTable({ alternateView: <p>Quadro kanban</p> })
    expect(screen.getByText('Quadro kanban')).toBeTruthy()
    expect(screen.queryByText('Alfa')).toBeNull()
  })

  it('offers a retry when the load failed', () => {
    const onRetry = vi.fn()
    renderTable({ rows: [], total: 0, error: 'Falhou', onRetry })
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
