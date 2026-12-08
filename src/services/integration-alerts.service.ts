import { logger } from '@/lib/axiom/logger'
import {
  integrationAlertText,
  planIntegrationAlerts,
} from '@/src/lib/integrations/alerts'
import { deriveIntegrationView } from '@/src/lib/integrations/registry'
import { ok, type Result } from '@/src/lib/result'
import { IntegrationStatusRepository } from '@/src/repositories/integration-status.repository'
import { emitNotification, workspaceAdminIds } from './notification-emitter'

export interface IntegrationAlertScanResult {
  workspaces: number
  notified: number
  cleared: number
}

const SETTINGS_PATH = '/settings/integrations'

/**
 * Daily scan: tells the workspace admins (and whoever connected it) when an
 * integration dropped to ERROR or its token is about to expire. The
 * `alertedStatus` stored per connection makes it one notice per state change.
 */
export const IntegrationAlertsService = {
  async scan(
    now: Date = new Date(),
  ): Promise<Result<IntegrationAlertScanResult>> {
    const workspaces =
      await IntegrationStatusRepository.workspaceIdsWithIntegrations()
    if (!workspaces.ok) return workspaces

    const result: IntegrationAlertScanResult = {
      workspaces: workspaces.value.length,
      notified: 0,
      cleared: 0,
    }

    for (const workspaceId of workspaces.value) {
      const loaded =
        await IntegrationStatusRepository.listByWorkspace(workspaceId)
      if (!loaded.ok) {
        logger.warn('integrations.alert_scan.workspace_failed', {
          component: 'IntegrationAlerts',
          workspaceId,
          code: loaded.error.code,
        })
        continue
      }
      const { snapshots, states } = loaded.value
      const stateOf = (kind: string, id: string) =>
        states.get(IntegrationStatusRepository.stateKey(kind, id)) ?? null
      const views = snapshots.map((snapshot) =>
        deriveIntegrationView(
          snapshot,
          stateOf(snapshot.kind, snapshot.id),
          now,
        ),
      )
      const actions = planIntegrationAlerts(
        views,
        (view) => stateOf(view.kind, view.id)?.alertedStatus ?? null,
      )

      for (const action of actions) {
        const { view } = action
        if (action.type === 'notify' && action.alert) {
          const text = integrationAlertText(view, action.alert)
          const admins = await workspaceAdminIds(workspaceId)
          await emitNotification({
            workspaceId,
            recipients: [...admins, view.ownerId],
            kind: 'INTEGRATION_ALERT',
            title: text.title,
            body: text.body,
            path: SETTINGS_PATH,
            dedupeKey: `integration-alert:${view.kind}:${view.id}:${action.alert}:${now.toISOString().slice(0, 10)}`,
          })
          result.notified++
        } else {
          result.cleared++
        }
        await IntegrationStatusRepository.markAlerted(
          view.kind,
          view.id,
          action.alert,
          now,
        )
      }
    }
    return ok(result)
  },
}
