import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { requireConsent } from '@/src/lib/consent'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { CrmReportHubService } from '@/src/services/crm-report-hub.service'
import { handleError, successResponse } from '@/utils/http-response'

type Params = { params: Promise<{ id: string; entryId: string }> }

/** Default entries answer 409 `CRM_REPORT_PROTECTED`: duplicate them instead. */
export const DELETE = withAxiom(async (_request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const consent = await requireConsent(
    auth.value.user.id,
    'DELETE /api/workspaces/[id]/crm/reports/catalog/[entryId]',
  )
  if (!consent.ok) return handleError(consent.error)

  const { id, entryId } = await ctx.params

  const result = await CrmReportHubService.remove(
    auth.value.user.id,
    id,
    entryId,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(null, 200)
})
