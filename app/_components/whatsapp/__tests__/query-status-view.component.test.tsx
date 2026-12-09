import { QueryClient, useQuery } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FeatureGate } from '@/app/_components/feature-gate'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import { apiFetch } from '@/src/hooks/_fetch'
import { queryRetryDelay, shouldRetryQuery } from '@/src/lib/query-retry'
import {
  getQueryStatus,
  type QueryStatusSource,
  QueryStatusView,
} from '../query-error-state'

vi.setConfig({ testTimeout: 20_000 })

const LIST = '/api/workspaces/ws_1/things'

function rateLimited() {
  return new Response(
    JSON.stringify({
      success: false,
      statusCode: 429,
      message: 'Muitas requisições',
      error: { code: 'RATE_LIMITED' },
    }),
    {
      status: 429,
      headers: { 'content-type': 'application/json', 'Retry-After': '1' },
    },
  )
}

function ok(data: unknown) {
  return new Response(JSON.stringify({ success: true, data }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

function retryingClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: shouldRetryQuery,
        retryDelay: queryRetryDelay,
        gcTime: 0,
      },
    },
  })
}

function Things() {
  const things = useQuery({
    queryKey: ['things'],
    queryFn: () => apiFetch<string[]>(LIST, undefined, 'Erro'),
  })
  return (
    <div>
      <h1>Coisas</h1>
      <QueryStatusView
        query={things}
        fallback='Não foi possível carregar as coisas.'
        skeleton={<div data-testid='skeleton' />}
      >
        <ul>
          {(things.data ?? []).map((thing) => (
            <li key={thing}>{thing}</li>
          ))}
        </ul>
      </QueryStatusView>
    </div>
  )
}

describe('getQueryStatus', () => {
  const base: QueryStatusSource = {
    data: undefined,
    isLoading: true,
    isError: false,
    isFetching: true,
    failureCount: 0,
    error: null,
    refetch: vi.fn(),
  }

  it('tells loading from retrying by the failure count', () => {
    expect(getQueryStatus(base)).toBe('loading')
    expect(getQueryStatus({ ...base, failureCount: 1 })).toBe('retrying')
  })

  it('lets data in hand win over a failure', () => {
    expect(
      getQueryStatus({ ...base, data: [], isError: true, isLoading: false }),
    ).toBe('ready')
    expect(getQueryStatus({ ...base, isError: true, isLoading: false })).toBe(
      'error',
    )
  })
})

describe('<QueryStatusView /> under a rate limit', () => {
  it('shows the retry notice, then the error, and recovers on a manual retry', async () => {
    let calls = 0
    mockFetch([
      {
        match: LIST,
        handler: () => {
          calls += 1
          return calls <= 2 ? rateLimited() : ok(['alfa'])
        },
      },
    ])
    renderWithQuery(<Things />, { client: retryingClient() })

    expect(screen.getByRole('heading', { name: 'Coisas' })).toBeTruthy()
    expect(
      (await screen.findByRole('status', {}, { timeout: 5000 })).textContent,
    ).toContain('Muitas requisições em pouco tempo. Tentando de novo...')
    expect(screen.getByTestId('skeleton')).toBeTruthy()

    const alert = await screen.findByRole('alert', {}, { timeout: 8000 })
    expect(alert.textContent).toContain('Aguarde alguns segundos')
    expect(screen.queryByTestId('skeleton')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('alfa')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('offers a manual retry while it is still trying', async () => {
    let calls = 0
    mockFetch([
      {
        match: LIST,
        handler: () => {
          calls += 1
          return calls === 1 ? rateLimited() : ok(['beta'])
        },
      },
    ])
    renderWithQuery(<Things />, { client: retryingClient() })
    await screen.findByRole('status', {}, { timeout: 5000 })
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('beta')).toBeTruthy()
  })
})

describe('<FeatureGate />', () => {
  it('never renders a blank page nor a false "unavailable" on a 429', async () => {
    mockFetch([{ match: '/features', handler: () => rateLimited() }])
    renderWithQuery(
      <FeatureGate
        workspaceId='ws_1'
        feature='communication.broadcasts'
        fallback={<p>Indisponível</p>}
      >
        <p>Conteúdo liberado</p>
      </FeatureGate>,
      { client: retryingClient() },
    )
    const alert = await screen.findByRole('alert', {}, { timeout: 8000 })
    expect(alert.textContent).toContain('Aguarde alguns segundos')
    expect(screen.queryByText('Indisponível')).toBeNull()
    expect(screen.queryByText('Conteúdo liberado')).toBeNull()
  })

  it('renders the children once the feature is on', async () => {
    mockFetch([
      {
        match: '/features',
        data: { 'communication.broadcasts': true },
      },
    ])
    renderWithQuery(
      <FeatureGate workspaceId='ws_1' feature='communication.broadcasts'>
        <p>Conteúdo liberado</p>
      </FeatureGate>,
    )
    expect(await screen.findByText('Conteúdo liberado')).toBeTruthy()
  })
})
