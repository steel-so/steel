import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { CheckCrmCommunicationBlocksSchema } from '@/src/schemas/crm-communication-block.schema'
import { CrmCommunicationBlockAdminService } from '@/src/services/crm-communication-block-admin.service'
import { readJsonBody } from '@/utils/http-request'
import {
  handleError,
  standardError,
  successResponse,
} from '@/utils/http-response'

type Params = { params: Promise<{ id: string }> }

/**
 * Which of the given rows are blocked (badge "Bloqueado"). Read-only, so a
 * POST only to carry the list in the body; returns just the blocked keys.
 */
export const POST = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id } = await ctx.params
  const json = await readJsonBody(request)
  if (!json.ok) return handleError(json.error)
  const parsed = CheckCrmCommunicationBlocksSchema.safeParse(json.value)
  if (!parsed.success) {
    return standardError(
      'VALIDATION_ERROR',
      'Dados inválidos',
      parsed.error.issues,
    )
  }

  const result = await CrmCommunicationBlockAdminService.checkMany(
    auth.value.user.id,
    id,
    parsed.data.items,
  )
  if (!result.ok) return handleError(result.error)
  return successResponse(result.value)
})
