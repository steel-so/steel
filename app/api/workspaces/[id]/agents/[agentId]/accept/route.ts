import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { requireConsent } from '@/src/lib/consent'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { AcceptSteelAgentOwnershipSchema } from '@/src/schemas/steel-agent.schema'
import { SteelAgentService } from '@/src/services/steel-agent.service'
import { readJsonBody } from '@/utils/http-request'
import {
  handleError,
  standardError,
  successResponse,
} from '@/utils/http-response'

type Params = { params: Promise<{ id: string; agentId: string }> }

/** The owner accepts lending their permissions to the agent (ADR 0094). */
export const POST = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const consent = await requireConsent(
    auth.value.user.id,
    'POST /api/workspaces/[id]/agents/[agentId]/accept',
  )
  if (!consent.ok) return handleError(consent.error)

  const [{ id, agentId }, json] = await Promise.all([
    ctx.params,
    readJsonBody(request),
  ])
  if (!json.ok) return handleError(json.error)
  const parsed = AcceptSteelAgentOwnershipSchema.safeParse(json.value)
  if (!parsed.success) {
    return standardError(
      'VALIDATION_ERROR',
      'Dados inválidos',
      parsed.error.issues,
    )
  }

  const result = await SteelAgentService.acceptOwnership(
    auth.value.user.id,
    id,
    agentId,
    new Date(parsed.data.updatedAt),
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})
