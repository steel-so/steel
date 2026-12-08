import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { CrmWorkflowVersionService } from '@/src/services/crm-workflow-version.service'
import {
  handleError,
  successResponse,
} from '@/utils/http-response'

type Params = { params: Promise<{ id: string; workflowId: string; versionId: string }> }

export const GET = withAxiom(async (_request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id, workflowId, versionId } = await ctx.params

  const result = await CrmWorkflowVersionService.get(
    auth.value.user.id,
    id,
    workflowId,
    versionId,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})
