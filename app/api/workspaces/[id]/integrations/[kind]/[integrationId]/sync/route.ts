import { parseIntegrationKindParam } from '@/src/lib/integrations/route-kind'
import { sdConfigRoute } from '@/src/lib/servicedesk/config-route'
import { IntegrationStatusService } from '@/src/services/integration-status.service'

/** "Sincronizar agora" for the integrations that have a sync job. */
export const POST = sdConfigRoute({
  consent: 'POST /api/workspaces/[id]/integrations/[kind]/[integrationId]/sync',
  allowEmptyBody: true,
  handler: async ({ userId, params }) => {
    const kind = parseIntegrationKindParam(params.kind)
    if (!kind.ok) return kind
    return IntegrationStatusService.sync(
      userId,
      params.id,
      kind.value,
      params.integrationId,
    )
  },
})
