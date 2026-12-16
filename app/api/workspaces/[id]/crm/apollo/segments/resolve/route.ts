import { sdConfigRoute } from '@/src/lib/servicedesk/config-route'
import { ResolveApolloSegmentSchema } from '@/src/schemas/crm-apollo.schema'
import { CrmApolloService } from '@/src/services/crm-apollo.service'

/** Keywords, NAICS/SIC and estimated total of a segment — 0 Apollo credits. */
export const POST = sdConfigRoute({
  body: ResolveApolloSegmentSchema,
  handler: ({ userId, params, body }) =>
    CrmApolloService.resolveSegment(userId, params.id, body),
})
