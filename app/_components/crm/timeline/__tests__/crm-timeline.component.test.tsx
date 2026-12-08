import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import type { TimelineEntryDTO } from '@/src/lib/crm-timeline/timeline'
import { CrmTimeline } from '../crm-timeline'

function entry(over: Partial<TimelineEntryDTO> = {}): TimelineEntryDTO {
  return {
    id: 'event:e1',
    category: 'PROFILE_CHANGE',
    action: 'field.updated',
    summary: 'Cargo: Gerente → Diretor',
    occurredAt: '2026-12-08T15:30:00.000Z',
    actor: { id: 'u1', label: 'Maria Souza', origin: 'USER' },
    origin: 'USER',
    channel: 'Manual (interface)',
    source: 'ui',
    before: { jobTitle: 'Gerente' },
    after: { jobTitle: 'Diretor' },
    diff: [{ label: 'Cargo', before: 'Gerente', after: 'Diretor' }],
    snippet: null,
    link: null,
    ...over,
  }
}

const lead = { type: 'LEAD', id: 'l1' } as const

describe('<CrmTimeline />', () => {
  it('shows the entry with date and time in São Paulo, actor and channel', async () => {
    mockFetch([
      {
        match: '/crm/leads/l1/timeline',
        data: { items: [entry()], nextCursor: null },
      },
    ])
    renderWithQuery(<CrmTimeline workspaceId='ws1' entity={lead} />)

    expect(screen.getByText('Carregando…')).toBeTruthy()
    expect(await screen.findByText('Cargo: Gerente → Diretor')).toBeTruthy()
    expect(
      screen.getByText(
        /08\/12\/2026 12:30 · Maria Souza · Manual \(interface\)/,
      ),
    ).toBeTruthy()
  })

  it('expands the before → after diff', async () => {
    mockFetch([
      {
        match: '/timeline',
        data: { items: [entry()], nextCursor: null },
      },
    ])
    renderWithQuery(<CrmTimeline workspaceId='ws1' entity={lead} />)
    await screen.findByText('Cargo: Gerente → Diretor')

    expect(screen.queryByTestId('timeline-diff')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalhes' }))
    const diff = screen.getByTestId('timeline-diff')
    expect(diff.textContent).toContain('Gerente')
    expect(diff.textContent).toContain('Diretor')

    fireEvent.click(screen.getByRole('button', { name: 'Ocultar detalhes' }))
    expect(screen.queryByTestId('timeline-diff')).toBeNull()
  })

  it('has one chip per category and filters through the API', async () => {
    const spy = mockFetch([
      { match: '/timeline', data: { items: [entry()], nextCursor: null } },
    ])
    renderWithQuery(<CrmTimeline workspaceId='ws1' entity={lead} />)
    await screen.findByText('Cargo: Gerente → Diretor')

    expect(
      screen.getAllByRole('button', { pressed: false }).length,
    ).toBeGreaterThanOrEqual(14)
    fireEvent.click(screen.getByTestId('timeline-chip-CAPTURE'))
    await waitFor(() => {
      const urls = spy.mock.calls.map((call) => String(call[0]))
      expect(urls.some((url) => url.includes('categories=CAPTURE'))).toBe(true)
    })
    expect(
      screen.getByTestId('timeline-chip-CAPTURE').getAttribute('aria-pressed'),
    ).toBe('true')
  })

  it('filters by period and actor', async () => {
    const spy = mockFetch([
      { match: '/timeline', data: { items: [], nextCursor: null } },
    ])
    renderWithQuery(<CrmTimeline workspaceId='ws1' entity={lead} />)
    await screen.findByText('Nenhum evento no histórico com esses filtros.')

    fireEvent.change(screen.getByLabelText('De'), {
      target: { value: '2026-12-01' },
    })
    fireEvent.change(screen.getByLabelText('Até'), {
      target: { value: '2026-12-31' },
    })
    fireEvent.change(screen.getByLabelText('Responsável'), {
      target: { value: 'automation' },
    })
    await waitFor(() => {
      const last = String(spy.mock.calls.at(-1)?.[0])
      expect(last).toContain('from=2026-12-01')
      expect(last).toContain('to=2026-12-31')
      expect(last).toContain('actor=automation')
    })
  })

  it('loads the next page with the cursor', async () => {
    const spy = mockFetch([
      {
        match: 'cursor=abc',
        data: {
          items: [entry({ id: 'event:e2', summary: 'Cidade: — → Rio' })],
          nextCursor: null,
        },
      },
      {
        match: '/timeline',
        data: { items: [entry()], nextCursor: 'abc' },
      },
    ])
    renderWithQuery(<CrmTimeline workspaceId='ws1' entity={lead} />)
    await screen.findByText('Cargo: Gerente → Diretor')

    fireEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))
    expect(await screen.findByText('Cidade: — → Rio')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).toBeNull()
    expect(
      spy.mock.calls.some((call) => String(call[0]).includes('cursor=abc')),
    ).toBe(true)
  })

  it('links a conversation and exports CSV with the active filters', async () => {
    mockFetch([
      {
        match: '/timeline',
        data: {
          items: [
            entry({
              id: 'whatsapp-conversation:c1',
              category: 'CONVERSATION',
              summary: 'Conversa no WhatsApp atendida pela IA',
              actor: { id: null, label: 'IA', origin: 'AI' },
              origin: 'AI',
              diff: [],
              before: null,
              after: null,
              snippet: 'Posso ajudar?',
              link: { type: 'CONVERSATION', id: 'c1' },
            }),
          ],
          nextCursor: null,
        },
      },
    ])
    renderWithQuery(
      <CrmTimeline workspaceId='ws1' workspaceSlug='acme' entity={lead} />,
    )
    await screen.findByText('Conversa no WhatsApp atendida pela IA')

    expect(
      screen.getByRole('link', { name: 'Abrir conversa' }).getAttribute('href'),
    ).toBe('/acme/zap?conversation=c1')
    fireEvent.click(screen.getByTestId('timeline-chip-CONVERSATION'))
    const csv = screen.getByRole('link', { name: /Exportar CSV/ })
    expect(csv.getAttribute('href')).toBe(
      '/api/workspaces/ws1/crm/leads/l1/timeline?categories=CONVERSATION&format=csv',
    )
  })

  it('shows an error state', async () => {
    mockFetch([{ match: '/timeline', status: 500, error: 'boom' }])
    renderWithQuery(<CrmTimeline workspaceId='ws1' entity={lead} />)
    expect(
      await screen.findByText('Não foi possível carregar o histórico.'),
    ).toBeTruthy()
  })

  it('uses the customer route with the kind', async () => {
    const spy = mockFetch([
      { match: '/timeline', data: { items: [], nextCursor: null } },
    ])
    renderWithQuery(
      <CrmTimeline
        workspaceId='ws1'
        entity={{ type: 'CUSTOMER', id: 'p9', kind: 'PERSON' }}
      />,
    )
    await screen.findByText('Nenhum evento no histórico com esses filtros.')
    expect(String(spy.mock.calls[0][0])).toBe(
      '/api/workspaces/ws1/crm/customers/p9/timeline?kind=PERSON',
    )
  })
})
