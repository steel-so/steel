import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ShortcutsProvider } from '@/app/_components/shortcuts/shortcuts-provider'
import {
  type FetchRoute,
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { NotificationInbox } from '../notification-inbox'

vi.setConfig({ testTimeout: 20_000 })

const notify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))

const search = vi.hoisted(() => ({ value: '' }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search.value),
}))

const BASE = '/api/workspaces/ws_1/notifications'

function notification(overrides: Record<string, unknown> = {}) {
  return {
    id: 'n1',
    workspaceId: 'ws_1',
    kind: 'SD_TICKET_MESSAGE',
    title: 'Nova mensagem em INC-000123',
    body: 'Cliente: a VPN voltou a cair.',
    href: '/acme/servicedesk/tickets/123',
    read: false,
    readAt: null,
    archived: false,
    archivedAt: null,
    snoozedUntil: null,
    module: 'SERVICE_DESK',
    moduleLabel: 'ServiceDesk',
    kindLabel: 'Nova mensagem',
    icon: 'message',
    color: 'indigo',
    createdAt: new Date().toISOString(),
    ...overrides,
  }
}

function page(items: unknown[], extra: Record<string, unknown> = {}) {
  return {
    items,
    unreadCount: 1,
    nextCursor: null,
    counts: { all: items.length, unread: 1, archived: 0, snoozed: 3 },
    ...extra,
  }
}

const IN_4_MIN = () => new Date(Date.now() + 4 * 60 * 1000).toISOString()
const IN_2_DAYS = () =>
  new Date(Date.now() + 2 * 24 * 60 * 60 * 1000 + 60_000).toISOString()

function pendingAction(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pa1',
    conversationId: 'conv1',
    agentRunId: null,
    toolName: 'sd_update_ticket',
    kind: 'UPDATE',
    module: 'SERVICE_DESK',
    preview: {
      title: 'Alterar prioridade do chamado INC-000040',
      summary: 'Sobe a prioridade.',
      fields: [{ label: 'Prioridade', before: 'Média', after: 'Alta' }],
    },
    status: 'PENDING',
    requiresDoubleConfirm: false,
    resultSummary: null,
    error: null,
    expiresAt: IN_4_MIN(),
    decidedAt: null,
    executedAt: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  }
}

const AI_PENDING = () => ({
  count: 2,
  items: [
    {
      source: 'ASSISTANT',
      action: pendingAction(),
      path: '/ai/conv1',
      conversation: { id: 'conv1', title: 'Priorizar a VPN' },
      agent: null,
      runId: null,
      client: null,
    },
    {
      source: 'AGENT',
      action: pendingAction({
        id: 'pa2',
        conversationId: null,
        agentRunId: 'run1',
        kind: 'DELETE',
        toolName: 'crm_delete_opportunity',
        requiresDoubleConfirm: true,
        expiresAt: IN_2_DAYS(),
        preview: {
          title: 'Excluir a oportunidade “Renovação Acme”',
          summary: '',
          fields: [{ label: 'Valor', after: 'R$ 12.000,00' }],
        },
      }),
      path: '/ai/agents/ag1/runs/run1',
      conversation: null,
      agent: { id: 'ag1', name: 'Triagem' },
      runId: 'run1',
      client: null,
    },
  ],
})

function routes(extra: FetchRoute[] = []): FetchRoute[] {
  return [
    ...extra,
    { match: `${BASE}/ai-pending`, handler: AI_PENDING },
    {
      match: `${BASE}/preferences/delivery`,
      data: { browserEnabled: false },
    },
    {
      method: 'POST',
      match: /\/ai\/actions\/pa1\/confirm/,
      data: pendingAction({ status: 'EXECUTED', resultSummary: 'Feito' }),
    },
    {
      method: 'POST',
      match: /\/agents\/runs\/run1\/actions\/pa2\/approve/,
      data: pendingAction({ id: 'pa2', status: 'EXECUTED' }),
    },
    {
      method: 'POST',
      match: /\/agents\/runs\/run1\/actions\/pa2\/reject/,
      data: pendingAction({ id: 'pa2', status: 'CANCELED' }),
    },
    { match: BASE, handler: () => page([notification()]) },
  ]
}

function render() {
  return renderWithQuery(
    <ShortcutsProvider>
      <NotificationInbox workspaceId='ws_1' slug='acme' userId='u_me' />
    </ShortcutsProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  search.value = ''
  try {
    window.localStorage.clear()
  } catch {
    // jsdom without storage: nothing to clear.
  }
})

describe('<NotificationInbox /> — pendências da IA', () => {
  it('abre direto pela URL (?view=ai), lista com contagem e confirma inline', async () => {
    search.value = 'view=ai'
    const spy = mockFetch(routes())
    render()

    const region = await screen.findByRole('region', {
      name: 'Pendências da IA',
    })
    expect(
      screen.getByRole('button', { name: /Pendências da IA/ }).textContent,
    ).toContain('2')

    const first = within(region).getByRole('article', {
      name: 'Pendência da IA: Alterar prioridade do chamado INC-000040',
    })
    expect(within(first).getByText('Média')).toBeTruthy()
    expect(within(first).getByText('Alta')).toBeTruthy()
    expect(first.textContent).toMatch(/Expira em [45] min/)
    expect(
      within(first)
        .getByRole('link', { name: 'Abrir conversa' })
        .getAttribute('href'),
    ).toBe('/acme/ai/conv1')

    fireEvent.click(within(first).getByRole('button', { name: 'Confirmar' }))
    await waitFor(() =>
      expect(fetchBody(spy, /\/ai\/actions\/pa1\/confirm/)).toEqual({}),
    )
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Feito'))
  })

  it('exclusão de agente pede confirmação dupla e envia doubleConfirmed', async () => {
    search.value = 'view=ai'
    const spy = mockFetch(routes())
    render()

    const card = await screen.findByRole('article', {
      name: 'Pendência da IA: Excluir a oportunidade “Renovação Acme”',
    })
    expect(within(card).getByText(/Agente · Triagem/)).toBeTruthy()
    expect(within(card).getByText('Expira em 2 dias')).toBeTruthy()

    fireEvent.click(within(card).getByRole('button', { name: 'Aprovar' }))
    // Nothing is sent before the second confirmation.
    expect(fetchBody(spy, /\/approve/)).toBeUndefined()

    fireEvent.click(
      await screen.findByRole('button', { name: 'Excluir definitivamente' }),
    )
    await waitFor(() =>
      expect(
        fetchBody(spy, /\/agents\/runs\/run1\/actions\/pa2\/approve/),
      ).toEqual({ doubleConfirmed: true }),
    )
  })

  it('rejeita uma aprovação de agente', async () => {
    search.value = 'view=ai'
    const spy = mockFetch(routes())
    render()

    const card = await screen.findByRole('article', {
      name: 'Pendência da IA: Excluir a oportunidade “Renovação Acme”',
    })
    fireEvent.click(within(card).getByRole('button', { name: 'Rejeitar' }))
    await waitFor(() => expect(fetchBody(spy, /\/pa2\/reject/)).toEqual({}))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Ação rejeitada'),
    )
  })

  it('o link de confirmação do MCP destaca a ação (?action=)', async () => {
    search.value = 'view=ai&action=pa1'
    Element.prototype.scrollIntoView = vi.fn()
    mockFetch(routes())
    render()

    const card = await screen.findByRole('article', {
      name: 'Pendência da IA: Alterar prioridade do chamado INC-000040',
    })
    expect(card.getAttribute('aria-current')).toBe('true')
    expect(
      screen.queryByText(/A ação deste link não está mais pendente/),
    ).toBeNull()
  })

  it('avisa quando a ação do link não está mais pendente', async () => {
    search.value = 'view=ai&action=gone'
    mockFetch(routes())
    render()
    expect(
      await screen.findByText(/A ação deste link não está mais pendente/),
    ).toBeTruthy()

    search.value = 'view=ai&action=gone'
    mockFetch(
      routes([{ match: `${BASE}/ai-pending`, data: { items: [], count: 0 } }]),
    )
    render()
    expect(await screen.findByText(/Nenhuma pendência da IA/)).toBeTruthy()
  })

  it('mostra o estado vazio quando não há pendências', async () => {
    search.value = 'view=ai'
    mockFetch(
      routes([{ match: `${BASE}/ai-pending`, data: { items: [], count: 0 } }]),
    )
    render()
    expect(await screen.findByText(/Nenhuma pendência da IA/)).toBeTruthy()
  })
})
