import { describe, expect, it } from 'vitest'
import {
  deriveIntegrationView,
  INTEGRATION_KINDS,
  INTEGRATION_REGISTRY,
  type IntegrationSnapshot,
  TOKEN_EXPIRY_WARNING_DAYS,
} from '@/src/lib/integrations/registry'

const NOW = new Date('2026-12-18T12:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000

function snapshot(
  overrides: Partial<IntegrationSnapshot> = {},
): IntegrationSnapshot {
  return {
    kind: 'SOCIAL',
    id: 'conn-1',
    workspaceId: 'ws-1',
    provider: 'INSTAGRAM',
    name: '@steel',
    rawStatus: 'CONNECTED',
    statusError: null,
    tokenExpiresAt: null,
    canRefreshToken: false,
    nativeLastSyncAt: null,
    nativeLastAttemptAt: null,
    nativeLastError: null,
    ownerId: 'user-1',
    manageUrl: '/settings/social',
    ...overrides,
  }
}

describe('integration registry', () => {
  it('has one entry per kind', () => {
    expect(Object.keys(INTEGRATION_REGISTRY).sort()).toEqual(
      [...INTEGRATION_KINDS].sort(),
    )
  })
})

describe('deriveIntegrationView status per provider', () => {
  it('maps OAuth connections (social)', () => {
    expect(deriveIntegrationView(snapshot(), null, NOW).status).toBe(
      'CONNECTED',
    )
    const expired = deriveIntegrationView(
      snapshot({ rawStatus: 'EXPIRED' }),
      null,
      NOW,
    )
    expect(expired.status).toBe('ERROR')
    expect(expired.reason).toContain('expirou')
    const revoked = deriveIntegrationView(
      snapshot({ rawStatus: 'REVOKED' }),
      null,
      NOW,
    )
    expect(revoked.status).toBe('DISCONNECTED')
    expect(revoked.alert).toBeNull()
  })

  it('maps Google Business like the other OAuth providers and allows sync', () => {
    const view = deriveIntegrationView(
      snapshot({ kind: 'GOOGLE_BUSINESS', provider: 'GOOGLE_BUSINESS' }),
      null,
      NOW,
    )
    expect(view.status).toBe('CONNECTED')
    expect(view.reconnectStrategy).toBe('OAUTH_REDIRECT')
    expect(view.canSync).toBe(true)
  })

  it('maps WhatsApp statuses and picks the strategy by provider', () => {
    const base = { kind: 'WHATSAPP' as const }
    const zapi = deriveIntegrationView(
      snapshot({ ...base, provider: 'ZAPI', rawStatus: 'DISCONNECTED' }),
      null,
      NOW,
    )
    expect(zapi.status).toBe('DISCONNECTED')
    expect(zapi.reconnectStrategy).toBe('ZAPI_QR')
    const meta = deriveIntegrationView(
      snapshot({
        ...base,
        provider: 'META',
        rawStatus: 'ERROR',
        statusError: 'Token inválido',
      }),
      null,
      NOW,
    )
    expect(meta.status).toBe('ERROR')
    expect(meta.reason).toBe('Token inválido')
    expect(meta.reconnectStrategy).toBe('META_REFRESH')
    expect(
      deriveIntegrationView(
        snapshot({ ...base, provider: 'META', rawStatus: 'CONNECTING' }),
        null,
        NOW,
      ).status,
    ).toBe('ATTENTION')
  })

  it('maps workspace integrations: Slack re-consents, the rest revalidate', () => {
    const slack = deriveIntegrationView(
      snapshot({ kind: 'WORKSPACE_INTEGRATION', provider: 'SLACK' }),
      null,
      NOW,
    )
    expect(slack.reconnectStrategy).toBe('OAUTH_REDIRECT')
    const github = deriveIntegrationView(
      snapshot({
        kind: 'WORKSPACE_INTEGRATION',
        provider: 'GITHUB',
        rawStatus: 'ERROR',
        statusError: '401 Bad credentials',
      }),
      null,
      NOW,
    )
    expect(github.status).toBe('ERROR')
    expect(github.reconnectStrategy).toBe('REVALIDATE')
    expect(github.reason).toBe('401 Bad credentials')
  })

  it('maps sending domains', () => {
    const kind = 'SENDING_DOMAIN' as const
    const status = (rawStatus: string) =>
      deriveIntegrationView(snapshot({ kind, rawStatus }), null, NOW).status
    expect(status('VERIFIED')).toBe('CONNECTED')
    expect(status('PENDING')).toBe('ATTENTION')
    expect(status('NOT_STARTED')).toBe('ATTENTION')
    expect(status('TEMPORARY_FAILURE')).toBe('ATTENTION')
    expect(status('FAILED')).toBe('ERROR')
  })

  it('maps webhooks, integration keys, e-mail accounts and competitors', () => {
    const view = (s: Partial<IntegrationSnapshot>) =>
      deriveIntegrationView(snapshot(s), null, NOW)
    expect(view({ kind: 'WEBHOOK', rawStatus: 'DISABLED' }).status).toBe(
      'DISCONNECTED',
    )
    expect(view({ kind: 'WEBHOOK', rawStatus: 'FAILING' }).status).toBe(
      'ATTENTION',
    )
    expect(view({ kind: 'INTEGRATION_KEY', rawStatus: 'REVOKED' }).status).toBe(
      'DISCONNECTED',
    )
    expect(view({ kind: 'INTEGRATION_KEY' }).canReconnect).toBe(false)
    expect(view({ kind: 'EMAIL_ACCOUNT' }).status).toBe('ATTENTION')
    expect(
      view({ kind: 'EMAIL_ACCOUNT', nativeLastSyncAt: NOW }).status,
    ).toBe('CONNECTED')
    expect(view({ kind: 'COMPETITOR', rawStatus: 'SYNC_FAILED' }).status).toBe(
      'ERROR',
    )
  })
})

describe('token expiry window', () => {
  it('warns when a non-refreshable token expires inside the window', () => {
    const view = deriveIntegrationView(
      snapshot({ tokenExpiresAt: new Date(NOW.getTime() + 3 * DAY) }),
      null,
      NOW,
    )
    expect(view.status).toBe('ATTENTION')
    expect(view.alert).toBe('TOKEN_EXPIRING')
    expect(view.reason).toContain('3 dias')
  })

  it('uses the singular for one day left', () => {
    const view = deriveIntegrationView(
      snapshot({ tokenExpiresAt: new Date(NOW.getTime() + DAY - 1000) }),
      null,
      NOW,
    )
    expect(view.reason).toContain('1 dia.')
  })

  it('is quiet right outside the window', () => {
    const view = deriveIntegrationView(
      snapshot({
        tokenExpiresAt: new Date(
          NOW.getTime() + (TOKEN_EXPIRY_WARNING_DAYS + 1) * DAY,
        ),
      }),
      null,
      NOW,
    )
    expect(view.status).toBe('CONNECTED')
    expect(view.alert).toBeNull()
  })

  it('treats an already expired token as an error', () => {
    const view = deriveIntegrationView(
      snapshot({ tokenExpiresAt: new Date(NOW.getTime() - 1000) }),
      null,
      NOW,
    )
    expect(view.status).toBe('ERROR')
    expect(view.alert).toBe('ERROR')
  })

  it('ignores the expiry when a refresh token renews it', () => {
    const view = deriveIntegrationView(
      snapshot({
        canRefreshToken: true,
        tokenExpiresAt: new Date(NOW.getTime() + 60 * 1000),
      }),
      null,
      NOW,
    )
    expect(view.status).toBe('CONNECTED')
  })
})

describe('last sync fields', () => {
  it('takes the latest of the native and recorded success', () => {
    const view = deriveIntegrationView(
      snapshot({ nativeLastSyncAt: new Date('2026-12-10T10:00:00.000Z') }),
      {
        lastSyncAt: new Date('2026-12-12T10:00:00.000Z'),
        lastAttemptAt: new Date('2026-12-12T10:00:00.000Z'),
        lastError: null,
      },
      NOW,
    )
    expect(view.lastSyncAt).toBe('2026-12-12T10:00:00.000Z')
    expect(view.lastError).toBeNull()
  })

  it('shows the last attempt and error when a sync failed after a success', () => {
    const view = deriveIntegrationView(
      snapshot(),
      {
        lastSyncAt: new Date('2026-12-10T10:00:00.000Z'),
        lastAttemptAt: new Date('2026-12-17T10:00:00.000Z'),
        lastError: 'timeout',
      },
      NOW,
    )
    expect(view.status).toBe('ATTENTION')
    expect(view.reason).toContain('timeout')
    expect(view.lastSyncAt).toBe('2026-12-10T10:00:00.000Z')
    expect(view.lastAttemptAt).toBe('2026-12-17T10:00:00.000Z')
    expect(view.lastError).toBe('timeout')
    expect(view.alert).toBeNull()
  })

  it('has null dates for a connection that never synced', () => {
    const view = deriveIntegrationView(snapshot(), null, NOW)
    expect(view.lastSyncAt).toBeNull()
    expect(view.lastAttemptAt).toBeNull()
  })
})
