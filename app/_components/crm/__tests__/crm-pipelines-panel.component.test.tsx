import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import { CrmPipelinesPanel } from '../crm-pipelines-panel'

const WS = 'ws_1'

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

const PIPELINES = [
  { id: 'pp1', name: 'Vendas B2B' },
  { id: 'pp2', name: 'Parcerias' },
]
const STAGES = [
  { id: 'st1', name: 'Prospecção', probability: 10, order: 0 },
  { id: 'st2', name: 'Negociação', probability: 60, order: 1 },
]

function setup(extra: Parameters<typeof mockFetch>[0] = []) {
  const spy = mockFetch([
    ...extra,
    { method: 'PATCH', match: '/stages/', data: {} },
    { method: 'DELETE', match: '/stages/', data: null },
    { method: 'POST', match: /pipelines\/pp1\/stages$/, data: { id: 'st3' } },
    { method: 'POST', match: /crm\/pipelines$/, data: { id: 'pp3' } },
    { method: 'DELETE', match: '/crm/pipelines/', data: null },
    { match: '/pipelines/pp1/stages', data: STAGES },
    { match: '/pipelines/pp2/stages', data: [] },
    { match: '/crm/pipelines', data: PIPELINES },
  ])
  renderWithQuery(<CrmPipelinesPanel workspaceId={WS} />)
  return spy
}

function patchBodies(spy: ReturnType<typeof mockFetch>) {
  return spy.mock.calls
    .filter(([, init]) => init?.method === 'PATCH')
    .map(([u, init]) => ({
      url: String(u),
      body: JSON.parse(String(init?.body)),
    }))
}

describe('<CrmPipelinesPanel />', () => {
  it('lists won and lost stages after the open ones', async () => {
    setup([
      {
        match: '/pipelines/pp1/stages',
        data: [
          { id: 'w', name: 'Ganho', probability: 100, category: 'WON' },
          { id: 'l', name: 'Perdido', probability: 0, category: 'LOST' },
          { id: 'o', name: 'Nova etapa', probability: 0, category: 'OPEN' },
        ],
      },
    ])
    await screen.findByText('Nova etapa')
    const names = ['Nova etapa', 'Ganho', 'Perdido'].map((n) =>
      screen.getByText(n),
    )
    const [open, won, lost] = names
    expect(
      open.compareDocumentPosition(won) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      won.compareDocumentPosition(lost) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('clamps probability to 0–100 when editing', async () => {
    const spy = setup()
    fireEvent.click(await screen.findByRole('button', { name: '60%' }))
    const input = screen.getByDisplayValue('60')
    fireEvent.change(input, { target: { value: '150' } })
    fireEvent.blur(input)

    await waitFor(() =>
      expect(patchBodies(spy)[0]?.body).toEqual({ probability: 100 }),
    )
  })
})
