import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { CrmCommunicationBlockAdminService } from '@/src/services/crm-communication-block-admin.service'
import { handleError } from '@/utils/http-response'

type Params = { params: Promise<{ id: string }> }

/** Active blocks as CSV. */
export const GET = withAxiom(async (_request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id } = await ctx.params
  const result = await CrmCommunicationBlockAdminService.exportCsv(
    auth.value.user.id,
    id,
  )
  if (!result.ok) return handleError(result.error)

  return new Response(result.value, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="lista-de-bloqueio.csv"',
    },
  })
})
