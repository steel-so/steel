import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { CrmMailingListService } from '@/src/services/crm-mailing-list.service'
import { handleError, successResponse } from '@/utils/http-response'

type Params = { params: Promise<{ id: string; listId: string }> }

/** Distinct company, location and origin values of a list's members. */
export const GET = withAxiom(async (_request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id, listId } = await ctx.params

  const result = await CrmMailingListService.memberFacets(
    auth.value.user.id,
    id,
    listId,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})
