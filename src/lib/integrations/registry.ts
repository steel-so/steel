/**
 * Unified integration registry (Ajustes > Integrações). Pure — no I/O — so the
 * API, the daily scan and the screen share one derivation of "how healthy is
 * this connection". A new provider is one entry in `INTEGRATION_REGISTRY` plus
 * one loader in `src/repositories/integration-status.repository.ts`.
 */

export const INTEGRATION_KINDS = [
  'SOCIAL',
  'GOOGLE_BUSINESS',
  'WHATSAPP',
  'WORKSPACE_INTEGRATION',
  'SENDING_DOMAIN',
  'WEBHOOK',
  'INTEGRATION_KEY',
  'EMAIL_ACCOUNT',
  'COMPETITOR',
] as const
export type IntegrationKind = (typeof INTEGRATION_KINDS)[number]

export function isIntegrationKind(value: string): value is IntegrationKind {
  return (INTEGRATION_KINDS as readonly string[]).includes(value)
}

export const INTEGRATION_STATUSES = [
  'CONNECTED',
  'ATTENTION',
  'DISCONNECTED',
  'ERROR',
] as const
export type IntegrationStatus = (typeof INTEGRATION_STATUSES)[number]

export const INTEGRATION_STATUS_LABEL: Record<IntegrationStatus, string> = {
  CONNECTED: 'Conectado',
  ATTENTION: 'Atenção',
  DISCONNECTED: 'Desconectado',
  ERROR: 'Erro',
}

/** How "Reconectar" works for one connection. */
export type ReconnectStrategy =
  | 'OAUTH_REDIRECT'
  | 'ZAPI_QR'
  | 'META_REFRESH'
  | 'REVALIDATE'
  | 'NONE'

/** Days before the expiry in which a token that cannot self-renew warns. */
export const TOKEN_EXPIRY_WARNING_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000

/** Provider-agnostic reading of one stored connection. */
export interface IntegrationSnapshot {
  kind: IntegrationKind
  id: string
  workspaceId: string
  /** Provider inside the kind: `INSTAGRAM`, `ZAPI`, `SLACK`... */
  provider: string
  /** What the user recognises it by. */
  name: string
  /** The provider table's own status value. */
  rawStatus: string
  statusError: string | null
  tokenExpiresAt: Date | null
  /** A refresh token exists, so an expiring access token renews itself. */
  canRefreshToken: boolean
  nativeLastSyncAt: Date | null
  nativeLastAttemptAt: Date | null
  nativeLastError: string | null
  /** Who connected it (may reconnect without being OWNER/ADMIN). */
  ownerId: string | null
  /** Where the connection is managed, relative to `/{workspace-slug}`. */
  manageUrl: string
}

/** Row of `IntegrationSyncState`, as far as the derivation cares. */
export interface IntegrationSyncStateRow {
  lastSyncAt: Date | null
  lastAttemptAt: Date | null
  lastError: string | null
}

interface StatusReading {
  status: IntegrationStatus
  reason: string | null
}

interface IntegrationRegistryEntry {
  kind: IntegrationKind
  label: string
  readStatus(snapshot: IntegrationSnapshot): StatusReading
  reconnect(snapshot: IntegrationSnapshot): ReconnectStrategy
  /** A "Sincronizar agora" action exists for this connection. */
  canSync(snapshot: IntegrationSnapshot): boolean
}

const ok: StatusReading = { status: 'CONNECTED', reason: null }

function oauthStatus(snapshot: IntegrationSnapshot): StatusReading {
  switch (snapshot.rawStatus) {
    case 'EXPIRED':
      return {
        status: 'ERROR',
        reason:
          'O acesso expirou. Reconecte a conta para voltar a publicar e coletar métricas.',
      }
    case 'REVOKED':
      return {
        status: 'DISCONNECTED',
        reason: 'O acesso foi revogado no provedor. Reconecte a conta.',
      }
    default:
      return ok
  }
}

export const INTEGRATION_REGISTRY: Record<
  IntegrationKind,
  IntegrationRegistryEntry
> = {
  SOCIAL: {
    kind: 'SOCIAL',
    label: 'Redes sociais e anúncios',
    readStatus: oauthStatus,
    reconnect: () => 'OAUTH_REDIRECT',
    canSync: () => false,
  },
  GOOGLE_BUSINESS: {
    kind: 'GOOGLE_BUSINESS',
    label: 'Perfil da Empresa no Google',
    readStatus: oauthStatus,
    reconnect: () => 'OAUTH_REDIRECT',
    canSync: (s) => s.rawStatus === 'CONNECTED',
  },
  WHATSAPP: {
    kind: 'WHATSAPP',
    label: 'WhatsApp',
    readStatus: (s) => {
      switch (s.rawStatus) {
        case 'CONNECTING':
          return {
            status: 'ATTENTION',
            reason: s.statusError ?? 'Aguardando o pareamento do número.',
          }
        case 'DISCONNECTED':
          return {
            status: 'DISCONNECTED',
            reason: s.statusError ?? 'O número está desconectado.',
          }
        case 'ERROR':
          return {
            status: 'ERROR',
            reason: s.statusError ?? 'A conexão apresentou erro.',
          }
        default:
          return ok
      }
    },
    reconnect: (s) => (s.provider === 'ZAPI' ? 'ZAPI_QR' : 'META_REFRESH'),
    canSync: () => true,
  },
  WORKSPACE_INTEGRATION: {
    kind: 'WORKSPACE_INTEGRATION',
    label: 'Slack, GitHub, GitLab e Apollo',
    readStatus: (s) => {
      switch (s.rawStatus) {
        case 'ERROR':
          return {
            status: 'ERROR',
            reason: s.statusError ?? 'A última validação falhou.',
          }
        case 'DISCONNECTED':
          return { status: 'DISCONNECTED', reason: 'Integração desconectada.' }
        default:
          return ok
      }
    },
    reconnect: (s) =>
      s.provider === 'SLACK' ? 'OAUTH_REDIRECT' : 'REVALIDATE',
    canSync: (s) => s.rawStatus !== 'DISCONNECTED',
  },
  SENDING_DOMAIN: {
    kind: 'SENDING_DOMAIN',
    label: 'Domínios de envio',
    readStatus: (s) => {
      switch (s.rawStatus) {
        case 'VERIFIED':
          return ok
        case 'FAILED':
          return {
            status: 'ERROR',
            reason:
              s.statusError ??
              'A verificação do DNS falhou. Revise os registros.',
          }
        case 'TEMPORARY_FAILURE':
          return {
            status: 'ATTENTION',
            reason:
              'Falha temporária na verificação do DNS. Tentaremos de novo.',
          }
        default:
          return {
            status: 'ATTENTION',
            reason: 'Aguardando a verificação dos registros DNS.',
          }
      }
    },
    reconnect: () => 'REVALIDATE',
    canSync: () => true,
  },
  WEBHOOK: {
    kind: 'WEBHOOK',
    label: 'Webhooks de saída',
    readStatus: (s) => {
      if (s.rawStatus === 'DISABLED') {
        return {
          status: 'DISCONNECTED',
          reason: s.statusError ?? 'O endpoint foi desativado.',
        }
      }
      if (s.rawStatus === 'FAILING') {
        return {
          status: 'ATTENTION',
          reason: s.statusError ?? 'As entregas estão falhando.',
        }
      }
      return ok
    },
    reconnect: () => 'NONE',
    canSync: () => false,
  },
  INTEGRATION_KEY: {
    kind: 'INTEGRATION_KEY',
    label: 'Chaves de integração do CRM',
    readStatus: (s) =>
      s.rawStatus === 'REVOKED'
        ? { status: 'DISCONNECTED', reason: 'A chave foi revogada.' }
        : ok,
    reconnect: () => 'NONE',
    canSync: () => false,
  },
  EMAIL_ACCOUNT: {
    kind: 'EMAIL_ACCOUNT',
    label: 'E-mail e agenda',
    readStatus: (s) =>
      s.nativeLastSyncAt
        ? ok
        : {
            status: 'ATTENTION',
            reason: 'A conta ainda não foi sincronizada.',
          },
    reconnect: () => 'NONE',
    canSync: () => false,
  },
  COMPETITOR: {
    kind: 'COMPETITOR',
    label: 'Concorrentes monitorados',
    readStatus: (s) =>
      s.rawStatus === 'SYNC_FAILED'
        ? {
            status: 'ERROR',
            reason:
              s.statusError ??
              'A última coleta do perfil do concorrente falhou.',
          }
        : ok,
    reconnect: () => 'NONE',
    canSync: () => false,
  },
}

export interface IntegrationView {
  kind: IntegrationKind
  id: string
  provider: string
  name: string
  status: IntegrationStatus
  statusLabel: string
  /** pt-BR explanation; null when everything is fine. */
  reason: string | null
  tokenExpiresAt: string | null
  lastSyncAt: string | null
  lastAttemptAt: string | null
  lastError: string | null
  reconnectStrategy: ReconnectStrategy
  canReconnect: boolean
  canSync: boolean
  ownerId: string | null
  manageUrl: string
  /** What deserves an in-app alert, if anything. */
  alert: IntegrationAlert | null
}

export type IntegrationAlert = 'ERROR' | 'TOKEN_EXPIRING'

function latest(...dates: (Date | null)[]): Date | null {
  let best: Date | null = null
  for (const date of dates) {
    if (date && (!best || date.getTime() > best.getTime())) best = date
  }
  return best
}

function daysUntil(date: Date, now: Date): number {
  return Math.ceil((date.getTime() - now.getTime()) / DAY_MS)
}

/**
 * Status of one connection: the provider's own reading, then two generic
 * overlays — a token that cannot self-renew is about to expire (or has), and
 * a failed sync after an otherwise healthy connection.
 */
export function deriveIntegrationView(
  snapshot: IntegrationSnapshot,
  state: IntegrationSyncStateRow | null,
  now: Date = new Date(),
): IntegrationView {
  const entry = INTEGRATION_REGISTRY[snapshot.kind]
  const lastSyncAt = latest(
    snapshot.nativeLastSyncAt,
    state?.lastSyncAt ?? null,
  )
  const lastAttemptAt = latest(
    snapshot.nativeLastAttemptAt,
    state?.lastAttemptAt ?? null,
    lastSyncAt,
  )
  const lastError = state?.lastError ?? snapshot.nativeLastError ?? null

  let { status, reason } = entry.readStatus(snapshot)
  let tokenExpiring = false

  if (
    status === 'CONNECTED' &&
    snapshot.tokenExpiresAt &&
    !snapshot.canRefreshToken
  ) {
    const days = daysUntil(snapshot.tokenExpiresAt, now)
    if (days <= 0) {
      status = 'ERROR'
      reason = 'O token expirou. Reconecte para voltar a sincronizar.'
    } else if (days <= TOKEN_EXPIRY_WARNING_DAYS) {
      status = 'ATTENTION'
      tokenExpiring = true
      reason = `O token expira em ${days} ${days === 1 ? 'dia' : 'dias'}. Reconecte antes que a integração pare.`
    }
  }

  if (status === 'CONNECTED' && lastError) {
    status = 'ATTENTION'
    reason = `A última sincronização falhou: ${lastError}`
  }

  const strategy = entry.reconnect(snapshot)
  return {
    kind: snapshot.kind,
    id: snapshot.id,
    provider: snapshot.provider,
    name: snapshot.name,
    status,
    statusLabel: INTEGRATION_STATUS_LABEL[status],
    reason,
    tokenExpiresAt: snapshot.tokenExpiresAt?.toISOString() ?? null,
    lastSyncAt: lastSyncAt?.toISOString() ?? null,
    lastAttemptAt: lastAttemptAt?.toISOString() ?? null,
    lastError,
    reconnectStrategy: strategy,
    canReconnect: strategy !== 'NONE',
    canSync: entry.canSync(snapshot),
    ownerId: snapshot.ownerId,
    manageUrl: snapshot.manageUrl,
    alert:
      status === 'ERROR' ? 'ERROR' : tokenExpiring ? 'TOKEN_EXPIRING' : null,
  }
}
