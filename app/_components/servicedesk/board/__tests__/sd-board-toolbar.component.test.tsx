import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import type { SdBoardFilters } from '../sd-board-state'
import { SdFilterBar } from '../sd-filter-bar'
import { SdNoPhasesNotice } from '../sd-no-phases-notice'

/**
 * The visual pass: the board toolbar must show **three** query controls, like
 * the CRM grids (search, `Filtrar`, `Ordenar`), not the ~20 dimensions nor the
 * 7 shortcuts spread across it — that was what made ServiceDesk look like a
 * different product.
 */

const WS = 'ws-1'
const SLUG = 'acme'

function renderBar(
  filters: SdBoardFilters = {},
  overrides: Partial<Parameters<typeof SdFilterBar>[0]> = {},
) {
  const onChange = vi.fn()
  const onSortChange = vi.fn()
  const onClearAll = vi.fn()
  const view = renderWithQuery(
    <SdFilterBar
      workspaceId={WS}
      filters={filters}
      onChange={onChange}
      agents={[]}
      fixedType='INCIDENT'
      sort='createdAt'
      order='desc'
      onSortChange={onSortChange}
      onClearAll={onClearAll}
      {...overrides}
    />,
  )
  return { ...view, onChange, onSortChange, onClearAll }
}

describe('<SdFilterBar />', () => {
  it('clears filters and ordering in a single update', () => {
    // Two calls would not do: the board's `onChange` and `onSortChange` both
    // close over the same render's state, so the second `replace` would put
    // the captured filters back and undo the first.
    const { onChange, onSortChange, onClearAll } = renderBar(
      { sla: 'breached' },
      { sort: 'title', order: 'asc' },
    )

    fireEvent.click(screen.getByRole('button', { name: 'Limpar tudo' }))

    expect(onClearAll).toHaveBeenCalledTimes(1)
    expect(onChange).not.toHaveBeenCalled()
    expect(onSortChange).not.toHaveBeenCalled()
  })
})

describe('<SdNoPhasesNotice />', () => {
  it('lets an admin create the default phases of the type right there', async () => {
    const fetchSpy = mockFetch([
      {
        method: 'POST',
        match: '/servicedesk/settings/seed-phases',
        data: { created: 8, kept: 0 },
      },
    ])
    renderWithQuery(
      <SdNoPhasesNotice workspaceId={WS} slug={SLUG} type='INCIDENT' isAdmin />,
    )

    fireEvent.click(
      screen.getByRole('button', {
        name: /Criar as fases padrão de incidente/,
      }),
    )

    await waitFor(() => {
      const call = fetchSpy.mock.calls.at(-1)
      expect(String(call?.[0])).toContain(
        `/api/workspaces/${WS}/servicedesk/settings/seed-phases`,
      )
      expect(JSON.parse(String(call?.[1]?.body))).toEqual({
        ticketType: 'INCIDENT',
      })
    })
  })
})
