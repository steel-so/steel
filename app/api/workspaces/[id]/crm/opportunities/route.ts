import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { requireConsent } from '@/src/lib/consent'
import { pageResponse } from '@/src/lib/page-response'
import {
  pageLimiterKey,
  parsePageWindow,
  toQueryWindow,
} from '@/src/lib/page-window'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import {
  CreateCrmOpportunitySchema,
  CrmOpportunityLossReasonSchema,
} from '@/src/schemas/crm-opportunity.schema'
import {
  formatBrl,
  notifyCrmOpportunityCreated,
} from '@/src/services/crm-notification-helpers'
import { CrmOpportunityService } from '@/src/services/crm-opportunity.service'
import { readJsonBody } from '@/utils/http-request'
import {
  handleError,
  standardError,
  successResponse,
} from '@/utils/http-response'

type Params = { params: Promise<{ id: string }> }

export const GET = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const { searchParams } = new URL(request.url)
  const page = parsePageWindow(searchParams)
  const limit = await consume(
    apiLimiter,
    pageLimiterKey(auth.value.user.id, page),
  )
  if (!limit.ok) return handleError(limit.error)

  const { id } = await ctx.params
  const parsedLossReason = CrmOpportunityLossReasonSchema.safeParse(
    searchParams.get('lossReason'),
  )

  const result = await CrmOpportunityService.list(auth.value.user.id, id, {
    pipelineId: searchParams.get('pipelineId') ?? undefined,
    stageId: searchParams.get('stageId') ?? undefined,
    productId: searchParams.get('productId') ?? undefined,
    leadId: searchParams.get('leadId') ?? undefined,
    lossReason: parsedLossReason.success ? parsedLossReason.data : undefined,
    page: toQueryWindow(page),
  })
  if (!result.ok) return handleError(result.error)

  return pageResponse(result.value, page)
})

export const POST = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const consent = await requireConsent(
    auth.value.user.id,
    'POST /api/workspaces/[id]/crm/opportunities',
  )
  if (!consent.ok) return handleError(consent.error)

  const { id } = await ctx.params
  const json = await readJsonBody(request, { allowEmpty: true })
  if (!json.ok) return handleError(json.error)
  const body = json.value
  const parsed = CreateCrmOpportunitySchema.safeParse(body)

  if (!parsed.success) {
    return standardError(
      'VALIDATION_ERROR',
      'Dados inválidos',
      parsed.error.issues,
    )
  }

  const result = await CrmOpportunityService.create(
    auth.value.user.id,
    id,
    parsed.data,
  )
  if (!result.ok) return handleError(result.error)

  void notifyCrmOpportunityCreated({
    workspaceId: id,
    opportunityId: result.value.id,
    name: result.value.name,
    ownerId: result.value.ownerId,
    amountLabel: formatBrl(result.value.amount),
    actorId: auth.value.user.id,
  })

  return successResponse(result.value, 201)
})
