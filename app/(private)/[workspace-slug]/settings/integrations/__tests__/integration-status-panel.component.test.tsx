import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { IntegrationView } from '@/src/lib/integrations/registry'
import { IntegrationStatusPanel } from '../integration-status-panel'

const notifyMock = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify: notifyMock }))

const WS = 'ws-1'
const LIST = `/api/workspaces/${WS}/integrations?view=status`

function view(overrides: Partial<IntegrationView> = {}): IntegrationView {
  return {
    kind: 'SOCIAL',
    id: 'c1',
    provider: 'INSTAGRAM',
    name: '@steel',
    status: 'CONNECTED',
    statusLabel: 'Conectado',
    reason: null,
    tokenExpiresAt: null,
    lastSyncAt: '2026-12-10T13:30:00.000Z',
    lastAttemptAt: '2026-12-10T13:30:00.000Z',
    lastError: null,
    reconnectStrategy: 'OAUTH_REDIRECT',
    canReconnect: true,
    canSync: false,
    ownerId: 'user-1',
    manageUrl: '/settings/social',
    alert: null,
    ...overrides,
  }
}

function renderPanel(
  props: Partial<Parameters<typeof IntegrationStatusPanel>[0]> = {},
) {
  const navigate = vi.fn()
  renderWithQuery(
    <IntegrationStatusPanel
      workspaceId={WS}
      workspaceSlug='acme'
      currentUserId='user-1'
      canManage
      navigate={navigate}
      {...props}
    />,
  )
  return { navigate }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('<IntegrationStatusPanel />', () => {
  it('shows status badge, reason and the last successful sync in São Paulo time', async () => {
    mockFetch([
      {
        match: LIST,
        data: [
          view({
            status: 'ERROR',
            statusLabel: 'Erro',
            reason: 'O acesso expirou.',
            lastAttemptAt: '2026-12-17T09:00:00.000Z',
            lastError: 'timeout',
          }),
        ],
      },
    ])
    renderPanel()

    const row = await screen.findByTestId('integration-row-SOCIAL-c1')
    expect(row.getAttribute('data-status')).toBe('ERROR')
    expect(within(row).getByText('Erro')).toBeTruthy()
    expect(within(row).getByText('O acesso expirou.')).toBeTruthy()
    expect(within(row).getByTestId('integration-last-sync').textContent).toBe(
      '10/12/2026, 10:30',
    )
    expect(within(row).getByText(/Última tentativa/)).toBeTruthy()
    expect(within(row).getByText('timeout')).toBeTruthy()
  })

  it('says a connection never synced', async () => {
    mockFetch([
      {
        match: LIST,
        data: [view({ lastSyncAt: null, lastAttemptAt: null })],
      },
    ])
    renderPanel()
    const row = await screen.findByTestId('integration-row-SOCIAL-c1')
    expect(within(row).getByTestId('integration-last-sync').textContent).toBe(
      'nunca',
    )
  })

  it('starts the OAuth redirect when Reconectar is clicked', async () => {
    const fetchSpy = mockFetch([
      { match: LIST, data: [view({ status: 'ERROR', statusLabel: 'Erro' })] },
      {
        method: 'POST',
        match: '/integrations/social/c1/reconnect',
        data: {
          strategy: 'OAUTH_REDIRECT',
          ok: false,
          redirectUrl: `/api/workspaces/${WS}/crm/social/instagram/connect?returnTo=integrations`,
          message: 'Redirecionando',
        },
      },
    ])
    const { navigate } = renderPanel()

    fireEvent.click(await screen.findByRole('button', { name: 'Reconectar' }))

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(
        `/api/workspaces/${WS}/crm/social/instagram/connect?returnTo=integrations`,
      ),
    )
    expect(fetchBody(fetchSpy, 'POST', '/reconnect')).toBeUndefined()
  })

  it('toasts success when a revalidation reconnects without redirect', async () => {
    mockFetch([
      {
        match: LIST,
        data: [
          view({
            kind: 'WORKSPACE_INTEGRATION',
            provider: 'GITHUB',
            reconnectStrategy: 'REVALIDATE',
          }),
        ],
      },
      {
        method: 'POST',
        match: '/reconnect',
        data: {
          strategy: 'REVALIDATE',
          ok: true,
          redirectUrl: null,
          message: 'Conexão validada.',
        },
      },
    ])
    const { navigate } = renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: 'Reconectar' }))
    await waitFor(() =>
      expect(notifyMock.success).toHaveBeenCalledWith('Conexão validada.'),
    )
    expect(navigate).not.toHaveBeenCalled()
  })

  it('toasts the server message when the reconnect fails', async () => {
    mockFetch([
      { match: LIST, data: [view()] },
      {
        method: 'POST',
        match: '/reconnect',
        status: 403,
        error: 'Permissão insuficiente',
      },
    ])
    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: 'Reconectar' }))
    await waitFor(() =>
      expect(notifyMock.error).toHaveBeenCalledWith('Permissão insuficiente'),
    )
  })

  it('runs Sincronizar agora only where a sync exists', async () => {
    mockFetch([
      {
        match: LIST,
        data: [
          view({ id: 'a', canSync: true }),
          view({ id: 'b', canSync: false }),
        ],
      },
      {
        method: 'POST',
        match: '/integrations/social/a/sync',
        data: { ok: true, message: '12 avaliações sincronizadas.' },
      },
    ])
    renderPanel()
    const buttons = await screen.findAllByRole('button', {
      name: /Sincronizar agora/,
    })
    expect(buttons).toHaveLength(1)
    fireEvent.click(buttons[0])
    await waitFor(() =>
      expect(notifyMock.success).toHaveBeenCalledWith(
        '12 avaliações sincronizadas.',
      ),
    )
  })

  it('hides the actions from members who did not connect it', async () => {
    mockFetch([
      {
        match: LIST,
        data: [view({ canSync: true, ownerId: 'someone-else' })],
      },
    ])
    renderPanel({ canManage: false })
    await screen.findByTestId('integration-row-SOCIAL-c1')
    expect(screen.queryByRole('button', { name: 'Reconectar' })).toBeNull()
    expect(
      screen.queryByRole('button', { name: /Sincronizar agora/ }),
    ).toBeNull()
  })

  it('keeps the actions for the member who connected it', async () => {
    mockFetch([{ match: LIST, data: [view({ ownerId: 'user-1' })] }])
    renderPanel({ canManage: false })
    expect(
      await screen.findByRole('button', { name: 'Reconectar' }),
    ).toBeTruthy()
  })

  it('toasts the result the OAuth callback brought back', async () => {
    mockFetch([{ match: LIST, data: [] }])
    renderPanel({ flash: { status: 'connected', reason: null } })
    await waitFor(() =>
      expect(notifyMock.success).toHaveBeenCalledWith(
        'Integração reconectada com sucesso.',
      ),
    )
  })

  it('toasts a failed reconnect with its reason', async () => {
    mockFetch([{ match: LIST, data: [] }])
    renderPanel({ flash: { status: 'error', reason: 'access_denied' } })
    await waitFor(() =>
      expect(notifyMock.error).toHaveBeenCalledWith(
        'Não foi possível reconectar a integração (access_denied).',
      ),
    )
  })

  it('says so when there is nothing connected', async () => {
    mockFetch([{ match: LIST, data: [] }])
    renderPanel()
    expect(
      await screen.findByText('Nenhuma integração conectada ainda.'),
    ).toBeTruthy()
  })
})
