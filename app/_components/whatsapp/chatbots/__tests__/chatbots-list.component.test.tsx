import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WorkspacePermissionsProvider } from '@/app/_components/workspace/workspace-permissions'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { ChatbotsList } from '../chatbots-list'

vi.setConfig({ testTimeout: 20_000 })

const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}))
const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

const BASE = '/api/workspaces/ws_1/whatsapp/chatbots'

const stats = {
  sessions: 12,
  running: 1,
  completed: 5,
  handedOffHuman: 4,
  handedOffAi: 2,
  expired: 0,
  cancelled: 0,
  failed: 0,
}

const bot = {
  id: 'bot_1',
  workspaceId: 'ws_1',
  connectionId: null,
  name: 'Atendimento inicial',
  description: 'Menu de boas-vindas',
  status: 'ACTIVE',
  triggerKind: 'NEW_CONVERSATION',
  keywords: [],
  sessionTtlMinutes: 720,
  publishedVersion: 2,
  publishedAt: '2026-10-01T12:00:00.000Z',
  hasUnpublishedChanges: true,
  createdAt: '2026-10-01T12:00:00.000Z',
  updatedAt: '2026-10-01T12:00:00.000Z',
  nodeCount: 6,
  stats,
}

const routes = [
  { match: BASE, data: [bot] },
  { match: '/whatsapp/connections', data: [] },
]

describe('<ChatbotsList />', () => {
  it('pauses an active bot', async () => {
    const spy = mockFetch([
      ...routes,
      { method: 'PUT', match: `${BASE}/bot_1/status`, data: bot },
    ])
    renderWithQuery(<ChatbotsList workspaceId='ws_1' slug='demo' />)

    fireEvent.click(await screen.findByRole('button', { name: 'Pausar' }))
    await waitFor(() =>
      expect(fetchBody(spy, '/status', 'PUT')).toEqual({ status: 'PAUSED' }),
    )
  })

  it('hides every mutating control from non-admins', async () => {
    mockFetch(routes)
    renderWithQuery(
      <WorkspacePermissionsProvider
        value={{ isPrivileged: false, permissions: null }}
      >
        <ChatbotsList workspaceId='ws_1' slug='demo' />
      </WorkspacePermissionsProvider>,
    )

    expect(await screen.findByText('Atendimento inicial')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Novo chatbot' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Pausar' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Excluir/ })).toBeNull()
    expect(screen.getByText('Ver fluxo')).toBeTruthy()
  })
})
