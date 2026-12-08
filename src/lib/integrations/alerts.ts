import type {
  IntegrationAlert,
  IntegrationKind,
  IntegrationView,
} from '@/src/lib/integrations/registry'

/** Kinds that already notify on their own (WhatsApp: connection-lost notice). */
const SELF_NOTIFYING_KINDS: readonly IntegrationKind[] = ['WHATSAPP']

export interface IntegrationAlertAction {
  view: IntegrationView
  /** `notify` once per state change; `clear` re-arms after recovery. */
  type: 'notify' | 'clear'
  alert: IntegrationAlert | null
}

/**
 * Idempotent per state change: a connection is notified when its alert state
 * differs from the one last notified, and re-armed (`clear`) when it recovers.
 * Running the scan twice on the same data yields no actions the second time
 * once the first run's `alertedStatus` has been stored.
 */
export function planIntegrationAlerts(
  views: readonly IntegrationView[],
  alertedStatusOf: (view: IntegrationView) => string | null,
): IntegrationAlertAction[] {
  const actions: IntegrationAlertAction[] = []
  for (const view of views) {
    if (SELF_NOTIFYING_KINDS.includes(view.kind)) continue
    const alerted = alertedStatusOf(view)
    if (view.alert && view.alert !== alerted) {
      actions.push({ view, type: 'notify', alert: view.alert })
    } else if (!view.alert && alerted) {
      actions.push({ view, type: 'clear', alert: null })
    }
  }
  return actions
}

export function integrationAlertText(
  view: IntegrationView,
  alert: IntegrationAlert,
): { title: string; body: string } {
  if (alert === 'TOKEN_EXPIRING') {
    return {
      title: `Token de ${view.name} perto de expirar`,
      body: `${view.reason ?? 'O acesso expira em breve.'} Abra Ajustes > Integrações e clique em Reconectar.`,
    }
  }
  return {
    title: `Integração com erro: ${view.name}`,
    body: `${view.reason ?? 'A integração parou de funcionar.'} Abra Ajustes > Integrações e clique em Reconectar.`,
  }
}
