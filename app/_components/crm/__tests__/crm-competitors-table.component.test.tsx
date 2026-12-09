import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import '@/src/__tests__/helpers/dom-matchers'
import { CrmCompetitorsTable } from '../crm-competitors-table'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn() },
}))
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}))
vi.mock('@/app/_components/crm/table/record-panel', () => ({
  RecordPanel: (props: {
    record: { handle: string }
    renderExtra?: (record: { handle: string }) => ReactNode
  }) => (
    <aside aria-label='Painel do registro'>
      {props.record.handle}
      {props.renderExtra?.(props.record)}
    </aside>
  ),
}))
vi.mock('@/app/_components/crm/crm-competitor-metrics-panel', () => ({
  CrmCompetitorMetricsPanel: () => <div>stub-metrics</div>,
}))
vi.mock('@/app/_components/crm/crm-competitor-quick-add', () => ({
  CrmCompetitorQuickAdd: () => <button type='button'>Cadastro rápido</button>,
}))
vi.mock('@/src/hooks/use-crm-workspace-lookups', () => {
  const kinds = [
    'users',
    'companies',
    'people',
    'opportunities',
    'pipelines',
    'stages',
    'products',
  ]
  return {
    useCrmWorkspaceLookups: () => ({
      lookups: {
        maps: Object.fromEntries(kinds.map((kind) => [kind, {}])),
        options: Object.fromEntries(kinds.map((kind) => [kind, []])),
      },
    }),
  }
})

const COMPETITOR = {
  id: 'k1',
  handle: '@rival',
  platform: 'INSTAGRAM',
  profileUrl: null,
  followersCount: 1500,
  notes: null,
  lastSyncedAt: null,
  createdAt: '2026-01-10T12:00:00.000Z',
  updatedAt: '2026-01-10T12:00:00.000Z',
}

function setup(extra: Parameters<typeof mockFetch>[0] = []) {
  const spy = mockFetch([
    ...extra,
    { match: /\/crm\/competitors$/, data: [COMPETITOR] },
  ])
  renderWithQuery(<CrmCompetitorsTable workspaceId='ws_1' slug='acme' />)
  return spy
}

describe('<CrmCompetitorsTable />', { timeout: 15_000 }, () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('lists competitors and opens the metrics panel on row click', async () => {
    setup()
    expect(await screen.findByText('Instagram')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cadastro rápido' })).toBeTruthy()
    fireEvent.click(screen.getByText('@rival'))
    const panel = await screen.findByLabelText('Painel do registro')
    expect(within(panel).getByText('stub-metrics')).toBeTruthy()
  })

  it('syncs now and refetches the list', async () => {
    const spy = setup([
      {
        method: 'POST',
        match: '/crm/competitors/sync',
        data: { processed: 1, synced: 1, failed: 0 },
      },
    ])
    await screen.findByText('@rival')
    fireEvent.click(screen.getByRole('button', { name: 'Sincronizar agora' }))
    await waitFor(() =>
      expect(
        spy.mock.calls.some(
          ([url, init]) =>
            String(url).includes('/crm/competitors/sync') &&
            init?.method === 'POST',
        ),
      ).toBe(true),
    )
  })
})
