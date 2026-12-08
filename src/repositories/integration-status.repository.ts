import { notFound } from '@/src/errors'
import {
  INTEGRATION_KINDS,
  type IntegrationKind,
  type IntegrationSnapshot,
  type IntegrationSyncStateRow,
} from '@/src/lib/integrations/registry'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

export type IntegrationStateRecord = IntegrationSyncStateRow & {
  alertedStatus: string | null
}

const stateKey = (kind: string, targetId: string) => `${kind}:${targetId}`

/**
 * Loads every connection of a workspace as a provider-agnostic snapshot. One
 * query per provider table; a new provider adds one block here.
 */
async function loadSnapshots(
  workspaceId: string,
  only?: { kind: IntegrationKind; id: string },
): Promise<IntegrationSnapshot[]> {
  const want = (kind: IntegrationKind) => !only || only.kind === kind
  const idFilter = only ? { id: only.id } : {}
  const out: IntegrationSnapshot[] = []

  if (want('SOCIAL')) {
    const rows = await prisma.crmSocialConnection.findMany({
      where: { workspaceId, ...idFilter },
      orderBy: { createdAt: 'asc' },
    })
    for (const row of rows) {
      out.push({
        kind: 'SOCIAL',
        id: row.id,
        workspaceId,
        provider: row.platform,
        name: row.accountName ?? row.externalAccountId,
        rawStatus: row.status,
        statusError: null,
        tokenExpiresAt: row.tokenExpiresAt,
        canRefreshToken: !!row.refreshToken,
        nativeLastSyncAt: null,
        nativeLastAttemptAt: null,
        nativeLastError: null,
        ownerId: row.createdById,
        manageUrl: '/settings/social',
      })
    }
  }

  if (want('GOOGLE_BUSINESS')) {
    const rows = await prisma.crmGoogleBusinessConnection.findMany({
      where: { workspaceId, ...idFilter },
    })
    for (const row of rows) {
      const synced = [row.lastReviewsSyncAt, row.lastMetricsSyncAt]
        .filter((d): d is Date => !!d)
        .sort((a, b) => b.getTime() - a.getTime())[0]
      out.push({
        kind: 'GOOGLE_BUSINESS',
        id: row.id,
        workspaceId,
        provider: 'GOOGLE_BUSINESS',
        name: row.locationTitle ?? row.googleEmail ?? 'Perfil da Empresa',
        rawStatus: row.status,
        statusError: null,
        tokenExpiresAt: row.tokenExpiresAt,
        canRefreshToken: !!row.refreshToken,
        nativeLastSyncAt: synced ?? null,
        nativeLastAttemptAt: null,
        nativeLastError: row.lastSyncError,
        ownerId: row.connectedById,
        manageUrl: '/crm/google/profile',
      })
    }
  }

  if (want('WHATSAPP')) {
    const rows = await prisma.whatsAppConnection.findMany({
      where: { workspaceId, ...idFilter },
      orderBy: { createdAt: 'asc' },
    })
    for (const row of rows) {
      out.push({
        kind: 'WHATSAPP',
        id: row.id,
        workspaceId,
        provider: row.provider,
        name: `${row.label} (${row.phoneNumber})`,
        rawStatus: row.status,
        statusError: row.statusError,
        tokenExpiresAt: null,
        canRefreshToken: false,
        nativeLastSyncAt: null,
        nativeLastAttemptAt: null,
        nativeLastError: null,
        ownerId: row.createdById,
        manageUrl:
          row.module === 'SERVICE_DESK'
            ? '/servicedesk/settings?tab=whatsapp'
            : '/settings/whatsapp',
      })
    }
  }

  if (want('WORKSPACE_INTEGRATION')) {
    const rows = await prisma.workspaceIntegration.findMany({
      where: { workspaceId, deletedAt: null, ...idFilter },
      orderBy: { createdAt: 'asc' },
    })
    for (const row of rows) {
      out.push({
        kind: 'WORKSPACE_INTEGRATION',
        id: row.id,
        workspaceId,
        provider: row.kind,
        name: row.externalName ?? row.externalId,
        rawStatus: row.status,
        statusError: row.statusError,
        tokenExpiresAt: null,
        canRefreshToken: false,
        nativeLastSyncAt:
          row.status === 'ACTIVE'
            ? ([row.lastCheckedAt, row.lastEventAt]
                .filter((d): d is Date => !!d)
                .sort((a, b) => b.getTime() - a.getTime())[0] ?? null)
            : null,
        nativeLastAttemptAt: row.lastCheckedAt,
        nativeLastError: null,
        ownerId: row.createdById,
        manageUrl: '/settings/integrations',
      })
    }
  }

  if (want('SENDING_DOMAIN')) {
    const rows = await prisma.workspaceSendingDomain.findMany({
      where: { workspaceId, ...idFilter },
      orderBy: { createdAt: 'asc' },
    })
    for (const row of rows) {
      out.push({
        kind: 'SENDING_DOMAIN',
        id: row.id,
        workspaceId,
        provider: 'RESEND',
        name: row.name,
        rawStatus: row.status,
        statusError: row.failureReason,
        tokenExpiresAt: null,
        canRefreshToken: false,
        nativeLastSyncAt: row.verifiedAt,
        nativeLastAttemptAt: row.lastCheckedAt,
        nativeLastError: null,
        ownerId: row.createdById,
        manageUrl: '/settings/email-domains',
      })
    }
  }

  if (want('WEBHOOK')) {
    const rows = await prisma.webhookEndpoint.findMany({
      where: { workspaceId, deletedAt: null, ...idFilter },
      orderBy: { createdAt: 'asc' },
    })
    for (const row of rows) {
      const disabled = !row.active || !!row.disabledAt
      out.push({
        kind: 'WEBHOOK',
        id: row.id,
        workspaceId,
        provider: 'WEBHOOK',
        name: row.url,
        rawStatus: disabled
          ? 'DISABLED'
          : row.failingSince
            ? 'FAILING'
            : 'ACTIVE',
        statusError: disabled
          ? row.disabledReason
          : row.failingSince
            ? 'As entregas estão falhando desde a última tentativa bem-sucedida.'
            : null,
        tokenExpiresAt: null,
        canRefreshToken: false,
        nativeLastSyncAt: row.lastSuccessAt,
        nativeLastAttemptAt: row.lastFailureAt,
        nativeLastError: null,
        ownerId: row.createdById,
        manageUrl: '/settings/integrations/webhooks',
      })
    }
  }

  if (want('INTEGRATION_KEY')) {
    const rows = await prisma.crmIntegrationApiKey.findMany({
      where: { workspaceId, ...idFilter },
      orderBy: { createdAt: 'asc' },
    })
    for (const row of rows) {
      out.push({
        kind: 'INTEGRATION_KEY',
        id: row.id,
        workspaceId,
        provider: 'API_KEY',
        name: `${row.name} (${row.prefix}…)`,
        rawStatus: row.revokedAt ? 'REVOKED' : 'ACTIVE',
        statusError: null,
        tokenExpiresAt: null,
        canRefreshToken: false,
        nativeLastSyncAt: row.lastUsedAt,
        nativeLastAttemptAt: row.lastUsedAt,
        nativeLastError: null,
        ownerId: row.createdById,
        manageUrl: '/crm/integration-keys',
      })
    }
  }

  if (want('EMAIL_ACCOUNT')) {
    const rows = await prisma.crmEmailAccount.findMany({
      where: { workspaceId, ...idFilter },
      orderBy: { createdAt: 'asc' },
    })
    for (const row of rows) {
      out.push({
        kind: 'EMAIL_ACCOUNT',
        id: row.id,
        workspaceId,
        provider: row.provider,
        name: row.email,
        rawStatus: 'ACTIVE',
        statusError: null,
        tokenExpiresAt: null,
        canRefreshToken: false,
        nativeLastSyncAt: row.lastSyncedAt,
        nativeLastAttemptAt: row.lastSyncedAt,
        nativeLastError: null,
        ownerId: row.userId,
        manageUrl: '/crm/email-sync',
      })
    }
  }

  if (want('COMPETITOR')) {
    const rows = await prisma.crmTrackedCompetitor.findMany({
      where: {
        workspaceId,
        deletedAt: null,
        syncStatus: { not: 'MANUAL' },
        ...idFilter,
      },
      orderBy: { createdAt: 'asc' },
    })
    for (const row of rows) {
      out.push({
        kind: 'COMPETITOR',
        id: row.id,
        workspaceId,
        provider: row.platform,
        name: row.displayName ?? row.handle,
        rawStatus: row.syncStatus,
        statusError: null,
        tokenExpiresAt: null,
        canRefreshToken: false,
        nativeLastSyncAt: row.lastSyncedAt,
        nativeLastAttemptAt: row.lastSyncedAt,
        nativeLastError: null,
        ownerId: row.createdById,
        manageUrl: '/crm/social',
      })
    }
  }

  return out
}

async function statesFor(
  snapshots: IntegrationSnapshot[],
): Promise<Map<string, IntegrationStateRecord>> {
  const clauses = INTEGRATION_KINDS.map((kind) => ({
    kind,
    targetId: {
      in: snapshots.filter((s) => s.kind === kind).map((s) => s.id),
    },
  })).filter((clause) => clause.targetId.in.length > 0)
  if (clauses.length === 0) return new Map()
  const rows = await prisma.integrationSyncState.findMany({
    where: { OR: clauses },
  })
  return new Map(rows.map((row) => [stateKey(row.kind, row.targetId), row]))
}

export const IntegrationStatusRepository = {
  stateKey,

  async listByWorkspace(workspaceId: string): Promise<
    Result<{
      snapshots: IntegrationSnapshot[]
      states: Map<string, IntegrationStateRecord>
    }>
  > {
    try {
      const snapshots = await loadSnapshots(workspaceId)
      return ok({ snapshots, states: await statesFor(snapshots) })
    } catch (error) {
      return err(dbError('Failed to list integrations', error))
    }
  },

  async findOne(
    workspaceId: string,
    kind: IntegrationKind,
    id: string,
  ): Promise<
    Result<{
      snapshot: IntegrationSnapshot
      state: IntegrationStateRecord | null
    }>
  > {
    try {
      const [snapshot] = await loadSnapshots(workspaceId, { kind, id })
      if (!snapshot) return err(notFound('Integration'))
      const states = await statesFor([snapshot])
      return ok({ snapshot, state: states.get(stateKey(kind, id)) ?? null })
    } catch (error) {
      return err(dbError('Failed to find integration', error))
    }
  },

  async workspaceIdsWithIntegrations(): Promise<Result<string[]>> {
    try {
      const groups = await Promise.all([
        prisma.crmSocialConnection.findMany({
          distinct: ['workspaceId'],
          select: { workspaceId: true },
        }),
        prisma.crmGoogleBusinessConnection.findMany({
          select: { workspaceId: true },
        }),
        prisma.whatsAppConnection.findMany({
          distinct: ['workspaceId'],
          select: { workspaceId: true },
        }),
        prisma.workspaceIntegration.findMany({
          where: { deletedAt: null },
          distinct: ['workspaceId'],
          select: { workspaceId: true },
        }),
        prisma.workspaceSendingDomain.findMany({
          distinct: ['workspaceId'],
          select: { workspaceId: true },
        }),
      ])
      return ok([
        ...new Set(groups.flatMap((rows) => rows.map((r) => r.workspaceId))),
      ])
    } catch (error) {
      return err(dbError('Failed to list workspaces with integrations', error))
    }
  },

  async markAlerted(
    kind: string,
    targetId: string,
    alertedStatus: string | null,
    now: Date,
  ): Promise<Result<void>> {
    try {
      await prisma.integrationSyncState.upsert({
        where: { kind_targetId: { kind, targetId } },
        create: {
          kind,
          targetId,
          alertedStatus,
          alertedAt: alertedStatus ? now : null,
        },
        update: { alertedStatus, alertedAt: alertedStatus ? now : null },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to record integration alert', error))
    }
  },
}
