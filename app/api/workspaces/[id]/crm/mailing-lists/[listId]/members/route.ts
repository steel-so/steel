import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { requireConsent } from '@/src/lib/consent'
import { queryObject } from '@/src/lib/query-object'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import {
  AddCrmMailingListMemberSchema,
  ListCrmMailingListMembersQuerySchema,
} from '@/src/schemas/crm-mailing-list.schema'
import { CrmMailingListService } from '@/src/services/crm-mailing-list.service'
import { readJsonBody } from '@/utils/http-request'
import {
  handleError,
  standardError,
  successResponse,
} from '@/utils/http-response'

type Params = { params: Promise<{ id: string; listId: string }> }

export const GET = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id, listId } = await ctx.params

  const filter = ListCrmMailingListMembersQuerySchema.safeParse(
    queryObject(request.url),
  )
  if (!filter.success) {
    return standardError(
      'VALIDATION_ERROR',
      'Parâmetros inválidos',
      filter.error.issues,
    )
  }

  const result = await CrmMailingListService.listMembers(
    auth.value.user.id,
    id,
    listId,
    filter.data,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})

export const POST = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const consent = await requireConsent(
    auth.value.user.id,
    'POST /api/workspaces/[id]/crm/mailing-lists/[listId]/members',
  )
  if (!consent.ok) return handleError(consent.error)

  const { id, listId } = await ctx.params
  const json = await readJsonBody(request, { allowEmpty: true })
  if (!json.ok) return handleError(json.error)
  const body = json.value
  const parsed = AddCrmMailingListMemberSchema.safeParse(body)

  if (!parsed.success) {
    return standardError(
      'VALIDATION_ERROR',
      'Dados inválidos',
      parsed.error.issues,
    )
  }

  const result = await CrmMailingListService.addMember(
    auth.value.user.id,
    id,
    listId,
    parsed.data,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value, 201)
})
