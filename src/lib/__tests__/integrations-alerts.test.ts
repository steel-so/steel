import { describe, expect, it } from 'vitest'
import {
  integrationAlertText,
  planIntegrationAlerts,
} from '@/src/lib/integrations/alerts'
import type { IntegrationView } from '@/src/lib/integrations/registry'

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
    lastSyncAt: null,
    lastAttemptAt: null,
    lastError: null,
    reconnectStrategy: 'OAUTH_REDIRECT',
    canReconnect: true,
    canSync: false,
    ownerId: 'u1',
    manageUrl: '/settings/social',
    alert: null,
    ...overrides,
  }
}

describe('planIntegrationAlerts', () => {
  it('notifies a new error once', () => {
    const errored = view({ status: 'ERROR', alert: 'ERROR' })
    expect(planIntegrationAlerts([errored], () => null)).toEqual([
      { view: errored, type: 'notify', alert: 'ERROR' },
    ])
    expect(planIntegrationAlerts([errored], () => 'ERROR')).toEqual([])
  })

  it('notifies again when the alert changes (expiring then expired)', () => {
    const errored = view({ status: 'ERROR', alert: 'ERROR' })
    expect(planIntegrationAlerts([errored], () => 'TOKEN_EXPIRING')).toEqual([
      { view: errored, type: 'notify', alert: 'ERROR' },
    ])
  })

  it('re-arms after recovery', () => {
    const healthy = view()
    expect(planIntegrationAlerts([healthy], () => 'ERROR')).toEqual([
      { view: healthy, type: 'clear', alert: null },
    ])
    expect(planIntegrationAlerts([healthy], () => null)).toEqual([])
  })

  it('leaves WhatsApp to its own connection-lost notice', () => {
    const whatsapp = view({ kind: 'WHATSAPP', status: 'ERROR', alert: 'ERROR' })
    expect(planIntegrationAlerts([whatsapp], () => null)).toEqual([])
  })
})

describe('integrationAlertText', () => {
  it('names the integration and points to the reconnect button', () => {
    const text = integrationAlertText(
      view({ reason: 'O acesso expirou.' }),
      'ERROR',
    )
    expect(text.title).toContain('@steel')
    expect(text.body).toContain('O acesso expirou.')
    expect(text.body).toContain('Reconectar')
    expect(integrationAlertText(view(), 'TOKEN_EXPIRING').title).toContain(
      'perto de expirar',
    )
  })
})
