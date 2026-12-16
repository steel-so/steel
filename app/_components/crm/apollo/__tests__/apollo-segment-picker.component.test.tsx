import { fireEvent, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { ApolloSearchFiltersDTO } from '@/src/schemas/crm-apollo.schema'
import { EMPTY_FILTERS } from '../apollo-labels'
import { ApolloSegmentPicker } from '../apollo-segment-picker'

const SEGMENTS = [
  { slug: 'saude', name: 'Saúde' },
  { slug: 'educacao', name: 'Educação' },
]

const RESOLVED = {
  segment: { slug: 'saude', name: 'Saúde' },
  keywords: ['hospitals & health care', 'medical practice'],
  naicsCodes: ['62'],
  sicCodes: ['8062'],
  totalEntries: 1234567,
}

function Harness() {
  const [filters, setFilters] = useState<ApolloSearchFiltersDTO>(EMPTY_FILTERS)
  return (
    <>
      <ApolloSegmentPicker
        workspaceId='ws1'
        value={filters}
        onChange={setFilters}
      />
      <output data-testid='keywords'>{filters.keywords}</output>
      <output data-testid='naics'>
        {filters.organizationNaicsCodes.join(',')}
      </output>
      <output data-testid='sic'>
        {filters.organizationSicCodes.join(',')}
      </output>
    </>
  )
}

describe('ApolloSegmentPicker', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('fills keywords and codes and shows the free total for Saúde', async () => {
    const spy = mockFetch([
      { match: '/crm/apollo/segments/resolve', method: 'POST', data: RESOLVED },
      { match: '/crm/apollo/segments', data: SEGMENTS },
    ])
    renderWithQuery(<Harness />)

    const select = await screen.findByLabelText('Segmento')
    await screen.findByRole('option', { name: 'Saúde' })
    fireEvent.change(select, { target: { value: 'Saúde' } })

    await waitFor(() =>
      expect(screen.getByTestId('keywords').textContent).toBe(
        'hospitals & health care, medical practice',
      ),
    )
    expect(screen.getByTestId('naics').textContent).toBe('62')
    expect(screen.getByTestId('sic').textContent).toBe('8062')
    expect(
      screen.getByText('Total estimado: 1.234.567 pessoas (0 crédito)'),
    ).toBeTruthy()
    expect(fetchBody(spy, '/segments/resolve')).toEqual({ text: 'Saúde' })
  })

  it('renders nothing when the catalog has no reviewed segment', async () => {
    mockFetch([{ match: '/crm/apollo/segments', data: [] }])
    renderWithQuery(<Harness />)
    await waitFor(() => expect(screen.queryByLabelText('Segmento')).toBeNull())
  })
})
