import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { requireConsent } from '@/src/lib/consent'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { SaveCrmReportViewSchema } from '@/src/schemas/crm-report-hub.schema'
import { CrmReportHubService } from '@/src/services/crm-report-hub.service'
import { readJsonBody } from '@/utils/http-request'
import {
  handleError,
  standardError,
  successResponse,
} from '@/utils/http-response'

type Params = { params: Promise<{ id: string; reportId: string }> }

/** The filters the caller last applied to this report (`null` when none). */
export const GET = withAxiom(async (_request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id, reportId } = await ctx.params

  const result = await CrmReportHubService.getSavedView(
    auth.value.user.id,
    id,
    reportId,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})

export const PUT = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const consent = await requireConsent(
    auth.value.user.id,
    'PUT /api/workspaces/[id]/crm/reports/[reportId]/view',
  )
  if (!consent.ok) return handleError(consent.error)

  const [{ id, reportId }, json] = await Promise.all([
    ctx.params,
    readJsonBody(request),
  ])
  if (!json.ok) return handleError(json.error)

  const parsed = SaveCrmReportViewSchema.safeParse(json.value)
  if (!parsed.success) {
    return standardError(
      'VALIDATION_ERROR',
      'Dados inválidos',
      parsed.error.issues,
    )
  }

  const result = await CrmReportHubService.saveView(
    auth.value.user.id,
    id,
    reportId,
    parsed.data,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})

export const DELETE = withAxiom(async (_request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id, reportId } = await ctx.params

  const result = await CrmReportHubService.clearSavedView(
    auth.value.user.id,
    id,
    reportId,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(null, 200)
})
