import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { CrmLeadLinkOptionsSchema } from '@/src/schemas/crm-lead-links.schema'
import { CrmLeadLinksService } from '@/src/services/crm-lead-links.service'
import {
  handleError,
  standardError,
  successResponse,
} from '@/utils/http-response'

type Params = { params: Promise<{ id: string; leadId: string }> }

export const GET = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id } = await ctx.params
  const { searchParams } = new URL(request.url)
  const parsed = CrmLeadLinkOptionsSchema.safeParse({
    kind: searchParams.get('kind') ?? undefined,
    q: searchParams.get('q') ?? undefined,
  })
  if (!parsed.success) {
    return standardError(
      'VALIDATION_ERROR',
      'Dados inválidos',
      parsed.error.issues,
    )
  }

  const result = await CrmLeadLinksService.options(
    auth.value.user.id,
    id,
    parsed.data.kind,
    parsed.data.q,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})
