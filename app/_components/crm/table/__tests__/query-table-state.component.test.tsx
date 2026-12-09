import { describe, expect, it } from 'vitest'
import { ApiError } from '@/src/hooks/_fetch'
import { RATE_LIMITED_MESSAGE } from '@/src/hooks/use-crm-resource-list'
import { queryTableState } from '../query-table-state'

function query(overrides: Record<string, unknown>) {
  return {
    data: undefined,
    isLoading: false,
    isError: false,
    isFetching: false,
    failureCount: 0,
    error: null,
    refetch: () => undefined,
    ...overrides,
  }
}

describe('queryTableState', () => {
  it('reports the retry while a rate-limited call is tried again', () => {
    const state = queryTableState(
      query({ isLoading: true, failureCount: 1, failureReason: 'x' }),
    )
    expect(state).toEqual({ error: null, retrying: true })
  })

  it('turns a final 429 into the pt-BR message', () => {
    const error = new ApiError('Too many requests', 'RATE_LIMITED', 429)
    const state = queryTableState(query({ isError: true, error }))
    expect(state).toEqual({ error: RATE_LIMITED_MESSAGE, retrying: false })
  })

  it('keeps the message of other errors', () => {
    const state = queryTableState(
      query({ isError: true, error: new Error('Falhou') }),
    )
    expect(state.error).toBe('Falhou')
  })
})
