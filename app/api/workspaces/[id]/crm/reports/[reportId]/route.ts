import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { requireConsent } from '@/src/lib/consent'
import { findCrmReport } from '@/src/lib/crm-reports/registry'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { UpdateCrmReportSchema } from '@/src/schemas/crm-report.schema'
import { CrmReportService } from '@/src/services/crm-report.service'
import { readJsonBody } from '@/utils/http-request'
import {
  handleError,
  standardError,
  successResponse,
} from '@/utils/http-response'
import { respondWithRegisteredReport } from './registered-report'

type Params = { params: Promise<{ id: string; reportId: string }> }

export const GET = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id, reportId } = await ctx.params

  // Reports of the code registry ("campaigns"...) share this path with the
  // custom reports (cuid ids): the registry id never collides with one.
  if (findCrmReport(reportId)) {
    return respondWithRegisteredReport(
      request,
      auth.value.user.id,
      id,
      reportId,
    )
  }

  const result = await CrmReportService.getById(
    auth.value.user.id,
    id,
    reportId,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})

export const PATCH = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const consent = await requireConsent(
    auth.value.user.id,
    'PATCH /api/workspaces/[id]/crm/reports/[reportId]',
  )
  if (!consent.ok) return handleError(consent.error)

  const [{ id, reportId }, json] = await Promise.all([
    ctx.params,
    readJsonBody(request),
  ])
  if (!json.ok) return handleError(json.error)
  const body = json.value
  const parsed = UpdateCrmReportSchema.safeParse(body)

  if (!parsed.success) {
    return standardError(
      'VALIDATION_ERROR',
      'Dados inválidos',
      parsed.error.issues,
    )
  }

  const result = await CrmReportService.update(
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

  const consent = await requireConsent(
    auth.value.user.id,
    'DELETE /api/workspaces/[id]/crm/reports/[reportId]',
  )
  if (!consent.ok) return handleError(consent.error)

  const { id, reportId } = await ctx.params

  const result = await CrmReportService.remove(auth.value.user.id, id, reportId)
  if (!result.ok) return handleError(result.error)

  return successResponse(null, 200)
})
