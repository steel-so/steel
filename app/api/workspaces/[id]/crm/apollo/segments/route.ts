import { sdConfigRoute } from '@/src/lib/servicedesk/config-route'
import { CrmApolloService } from '@/src/services/crm-apollo.service'

/** Reviewed segments of the global Apollo catalog (for the picker). */
export const GET = sdConfigRoute({
  handler: ({ userId, params }) =>
    CrmApolloService.listSegments(userId, params.id),
})
