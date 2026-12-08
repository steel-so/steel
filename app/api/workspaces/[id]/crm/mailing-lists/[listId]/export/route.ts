import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { queryObject } from '@/src/lib/query-object'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { ListCrmMailingListMembersQuerySchema } from '@/src/schemas/crm-mailing-list.schema'
import { CrmMailingListService } from '@/src/services/crm-mailing-list.service'
import { handleError, standardError } from '@/utils/http-response'

type Params = { params: Promise<{ id: string; listId: string }> }

/** The (filtered) members of a list as CSV (audited). */
export const GET = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id, listId } = await ctx.params
  const parsed = ListCrmMailingListMembersQuerySchema.safeParse(
    queryObject(request.url),
  )
  if (!parsed.success) {
    return standardError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Parâmetros inválidos',
      parsed.error.issues,
    )
  }

  const result = await CrmMailingListService.exportMembers(
    auth.value.user.id,
    id,
    listId,
    parsed.data,
  )
  if (!result.ok) return handleError(result.error)

  return new Response(result.value.csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${result.value.filename}"`,
      'Cache-Control': 'no-store',
    },
  })
})
