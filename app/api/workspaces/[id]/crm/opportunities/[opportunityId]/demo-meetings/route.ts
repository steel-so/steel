import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { requireConsent } from '@/src/lib/consent'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { CreateCrmDemoMeetingSchema } from '@/src/schemas/crm-demo-meeting.schema'
import { CrmDemoMeetingService } from '@/src/services/crm-demo-meeting.service'
import { readJsonBody } from '@/utils/http-request'
import {
  handleError,
  standardError,
  successResponse,
} from '@/utils/http-response'

type Params = { params: Promise<{ id: string; opportunityId: string }> }

export const GET = withAxiom(async (_request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id, opportunityId } = await ctx.params
  const result = await CrmDemoMeetingService.list(auth.value.user.id, id, {
    opportunityId,
  })
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})

/**
 * Schedules a demo for the opportunity. When the opportunity has a lead, the
 * funnel's meeting record is created too; `leadSync` reports how that went.
 */
export const POST = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const consent = await requireConsent(
    auth.value.user.id,
    'POST /api/workspaces/[id]/crm/opportunities/[opportunityId]/demo-meetings',
  )
  if (!consent.ok) return handleError(consent.error)

  const [{ id, opportunityId }, json] = await Promise.all([
    ctx.params,
    readJsonBody(request, { allowEmpty: true }),
  ])
  if (!json.ok) return handleError(json.error)
  const parsed = CreateCrmDemoMeetingSchema.safeParse(json.value)
  if (!parsed.success) {
    return standardError(
      'VALIDATION_ERROR',
      'Dados inválidos',
      parsed.error.issues,
    )
  }

  const result = await CrmDemoMeetingService.schedule(
    auth.value.user.id,
    id,
    opportunityId,
    parsed.data,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value, 201)
})
