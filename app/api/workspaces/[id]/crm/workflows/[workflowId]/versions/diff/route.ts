import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { CrmWorkflowVersionService } from '@/src/services/crm-workflow-version.service'
import {
  handleError,
  standardError,
  successResponse,
} from '@/utils/http-response'

const DiffQuerySchema = z.object({
  from: z.string().trim().min(1).max(64),
  to: z.string().trim().min(1).max(64),
})

type Params = { params: Promise<{ id: string; workflowId: string }> }

export const GET = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id, workflowId } = await ctx.params
  const parsed = DiffQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams),
  )
  if (!parsed.success) {
    return standardError(
      'VALIDATION_ERROR',
      'Informe as versões a comparar',
      parsed.error.issues,
    )
  }

  const result = await CrmWorkflowVersionService.diff(
    auth.value.user.id,
    id,
    workflowId,
    parsed.data.from,
    parsed.data.to,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})
