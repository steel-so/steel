import { z } from 'zod'
import { sdConfigRoute } from '@/src/lib/servicedesk/config-route'
import { IntegrationStatusService } from '@/src/services/integration-status.service'
import { WorkspaceIntegrationService } from '@/src/services/workspace-integration.service'

const querySchema = z.object({ view: z.enum(['status']).optional() })

/**
 * Ajustes > Integrações.
 * - default: the Slack/GitHub/GitLab/Apollo overview (OWNER/ADMIN only);
 * - `?view=status`: every integration of the workspace with status, last
 *   sync and reconnect capability (any member).
 */
export const GET = sdConfigRoute({
  query: querySchema,
  handler: ({ userId, params, query }) =>
    query.view === 'status'
      ? IntegrationStatusService.list(userId, params.id)
      : WorkspaceIntegrationService.overview(userId, params.id),
})
