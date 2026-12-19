import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import { ApolloFunnelPanel } from '../apollo-funnel-panel'
import { EMPTY_FILTERS } from '../apollo-labels'

const FILTERS = {
  ...EMPTY_FILTERS,
  organizationLocations: ['Santos, Brazil'],
  personTitles: ['Contador'],
}

describe('ApolloFunnelPanel', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows the total after each filter when asked', async () => {
    mockFetch([
      {
        match: '/crm/apollo/funnel',
        method: 'POST',
        data: {
          steps: [
            { label: 'Cidade', totalEntries: 1200 },
            { label: 'Cargos de decisão', totalEntries: 80 },
          ],
        },
      },
    ])
    renderWithQuery(
      <ApolloFunnelPanel
        workspaceId='ws1'
        filters={FILTERS}
        disabled={false}
        onAdjust={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Ver funil dos filtros' }))
    await waitFor(() => expect(screen.getByText('Cidade')).toBeTruthy())
    expect(screen.getByText('Cargos de decisão')).toBeTruthy()
    expect(screen.getByText('80 pessoas')).toBeTruthy()
  })

  it('hands the adjusted filters to the search', () => {
    const onAdjust = vi.fn()
    renderWithQuery(
      <ApolloFunnelPanel
        workspaceId='ws1'
        filters={FILTERS}
        disabled={false}
        onAdjust={onAdjust}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Ampliar a busca' }))
    expect(onAdjust).toHaveBeenCalledWith({ ...FILTERS, personTitles: [] })
    fireEvent.click(screen.getByRole('button', { name: 'Incluir região' }))
    expect(onAdjust).toHaveBeenLastCalledWith({
      ...FILTERS,
      organizationLocations: ['Brazil'],
    })
  })

  it('disables an adjustment that would change nothing', () => {
    renderWithQuery(
      <ApolloFunnelPanel
        workspaceId='ws1'
        filters={EMPTY_FILTERS}
        disabled={false}
        onAdjust={vi.fn()}
      />,
    )
    const button = screen.getByRole('button', {
      name: 'Ampliar a busca',
    }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
  })
})
