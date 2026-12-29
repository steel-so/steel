import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import { shouldNotifyInBrowser } from '@/src/hooks/use-browser-notifications'
import {
  expiryLabel,
  isExpiringSoon,
  NotificationAiPendingCard,
} from '../notification-ai-pending-card'

const notify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))

const NOW = Date.parse('2026-10-07T12:00:00.000Z')
const MIN = 60 * 1000

beforeEach(() => {
  vi.clearAllMocks()
  try {
    window.localStorage.clear()
  } catch {
    // jsdom without storage.
  }
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('expiry countdown', () => {
  const at = (ms: number) => new Date(NOW + ms).toISOString()

  it('labels every range', () => {
    expect(expiryLabel(at(-1), NOW)).toBe('Expirada')
    expect(expiryLabel(at(30_000), NOW)).toBe('Expira em menos de 1 min')
    expect(expiryLabel(at(12 * MIN), NOW)).toBe('Expira em 12 min')
    expect(expiryLabel(at(150 * MIN), NOW)).toBe('Expira em 2 h')
    expect(expiryLabel(at(25 * 60 * MIN), NOW)).toBe('Expira em 1 dia')
    expect(expiryLabel(at(72 * 60 * MIN), NOW)).toBe('Expira em 3 dias')
  })

  it('warns in the last 5 minutes only', () => {
    expect(isExpiringSoon(at(4 * MIN), NOW)).toBe(true)
    expect(isExpiringSoon(at(6 * MIN), NOW)).toBe(false)
    expect(isExpiringSoon(at(-MIN), NOW)).toBe(false)
  })
})

describe('browser notifications', () => {
  const urgent = { kind: 'SD_SLA_BREACHED', title: 'SLA violado', at: 'x' }
  const ready = { enabled: true, hidden: true, permission: 'granted' as const }

  it('only for urgent kinds, enabled, granted and with the tab hidden', () => {
    expect(shouldNotifyInBrowser(urgent, ready)).toBe(true)
    expect(shouldNotifyInBrowser({ kind: 'CRM_DEAL_CLOSED' }, ready)).toBe(
      false,
    )
    expect(shouldNotifyInBrowser({}, ready)).toBe(false)
    expect(shouldNotifyInBrowser(urgent, { ...ready, enabled: false })).toBe(
      false,
    )
    expect(shouldNotifyInBrowser(urgent, { ...ready, hidden: false })).toBe(
      false,
    )
    expect(
      shouldNotifyInBrowser(urgent, { ...ready, permission: 'default' }),
    ).toBe(false)
  })
})

describe('<NotificationAiPendingCard />', () => {
  const base = {
    source: 'ASSISTANT' as const,
    path: '/ai',
    conversation: null,
    agent: null,
    runId: null,
    client: null,
    action: {
      id: 'pa9',
      conversationId: null,
      agentRunId: null,
      toolName: 'crm_update_lead',
      kind: 'ACTION' as const,
      module: 'CRM' as const,
      preview: { title: 'Enviar e-mail ao lead', summary: '' },
      status: 'PENDING' as const,
      requiresDoubleConfirm: false,
      autoExecuted: false,
      resultSummary: null,
      error: null,
      expiresAt: new Date(Date.now() + 10 * MIN).toISOString(),
      decidedAt: null,
      executedAt: null,
      createdAt: new Date().toISOString(),
    },
  }

  it('reports a failed execution and a cancel', async () => {
    mockFetch([
      {
        method: 'POST',
        match: /\/pa9\/confirm/,
        data: { ...base.action, status: 'FAILED', error: 'Sem permissão' },
      },
      {
        method: 'POST',
        match: /\/pa9\/cancel/,
        data: { ...base.action, status: 'CANCELED' },
      },
    ])
    renderWithQuery(
      <NotificationAiPendingCard
        workspaceId='ws_1'
        slug='acme'
        item={base}
        now={Date.now()}
      />,
    )
    expect(screen.getByText('Steel AI · Conversa com o Steel AI')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Sem permissão'),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Ação cancelada'),
    )
  })

  it('shows the server error and disables an expired action', async () => {
    mockFetch([
      {
        method: 'POST',
        match: /\/pa9\/confirm/,
        status: 409,
        error: 'A ação expirou',
      },
    ])
    const { rerender } = renderWithQuery(
      <NotificationAiPendingCard
        workspaceId='ws_1'
        slug='acme'
        item={base}
        now={Date.now()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalled())

    rerender(
      <NotificationAiPendingCard
        workspaceId='ws_1'
        slug='acme'
        item={base}
        now={Date.now() + 60 * MIN}
      />,
    )
    expect(screen.getByText('Expirada')).toBeTruthy()
    expect(
      (screen.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
  })
})
