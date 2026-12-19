import { sdConfigRoute } from '@/src/lib/servicedesk/config-route'
import { ok } from '@/src/lib/result'
import { ApolloFunnelSchema } from '@/src/schemas/crm-apollo.schema'
import { ApolloSearchEngine } from '@/src/services/apollo-search-engine.service'

/**
 * Total after each filter of a search — 0 Apollo credits (a few 1-person
 * counts, in sequence; it stops at the first failure, ADR 0086).
 */
export const POST = sdConfigRoute({
  body: ApolloFunnelSchema,
  handler: async ({ userId, params, body }) => {
    const steps = await ApolloSearchEngine.funnelFor(
      userId,
      params.id,
      body.filters,
    )
    return steps.ok ? ok({ steps: steps.value }) : steps
  },
})
