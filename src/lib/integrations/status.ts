import { logger } from '@/lib/axiom/logger'
import { runAsSystem } from '@/src/lib/db-scope'
import type { IntegrationKind } from '@/src/lib/integrations/registry'
import { prisma } from '@/src/lib/prisma'

const MAX_ERROR_LENGTH = 500

export interface IntegrationSyncOutcome {
  ok: boolean
  error?: string | null
}

/**
 * Records the outcome of one sync/webhook/refresh attempt of a connection.
 * Success stamps `lastSyncAt` and clears the error; failure keeps the last
 * success and stores the (truncated) reason. Never throws: telemetry must not
 * break the sync that calls it.
 */
export async function recordIntegrationSync(
  kind: IntegrationKind,
  targetId: string,
  outcome: IntegrationSyncOutcome,
  now: Date = new Date(),
): Promise<void> {
  const error = outcome.ok
    ? null
    : (outcome.error ?? 'Falha sem detalhes').slice(0, MAX_ERROR_LENGTH)
  const data = {
    lastAttemptAt: now,
    lastError: error,
    ...(outcome.ok ? { lastSyncAt: now } : {}),
  }
  try {
    await runAsSystem(() =>
      prisma.integrationSyncState.upsert({
        where: { kind_targetId: { kind, targetId } },
        create: { kind, targetId, ...data },
        update: data,
      }),
    )
  } catch (cause) {
    logger.warn('integrations.record_sync_failed', {
      component: 'IntegrationStatus',
      kind,
      targetId,
      reason: cause instanceof Error ? cause.message : 'unknown',
    })
  }
}
