import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { CrmDashboardService } from '@/src/services/crm-dashboard.service'
import { handleError, successResponse } from '@/utils/http-response'

type Params = { params: Promise<{ id: string }> }

/**
 * Pipeline, stage and member names behind the ids of CRM rows; with
 * `?module=COMMUNICATION`, the member names behind the attendants.
 */
export const GET = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id } = await ctx.params
  const module =
    new URL(request.url).searchParams.get('module') === 'COMMUNICATION'
      ? 'COMMUNICATION'
      : 'CRM'
  const result = await CrmDashboardService.lookups(
    auth.value.user.id,
    id,
    module,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})
