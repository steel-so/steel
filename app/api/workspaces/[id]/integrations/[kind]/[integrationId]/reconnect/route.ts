import { parseIntegrationKindParam } from '@/src/lib/integrations/route-kind'
import { sdConfigRoute } from '@/src/lib/servicedesk/config-route'
import { IntegrationStatusService } from '@/src/services/integration-status.service'

/**
 * "Reconectar": starts the provider's re-auth flow. Answers with the strategy
 * and, when the browser must finish it (OAuth consent, QR code), `redirectUrl`.
 */
export const POST = sdConfigRoute({
  consent:
    'POST /api/workspaces/[id]/integrations/[kind]/[integrationId]/reconnect',
  allowEmptyBody: true,
  handler: async ({ userId, params }) => {
    const kind = parseIntegrationKindParam(params.kind)
    if (!kind.ok) return kind
    return IntegrationStatusService.reconnect(
      userId,
      params.id,
      kind.value,
      params.integrationId,
    )
  },
})
