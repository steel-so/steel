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
  CreateCrmCompanySchema,
  ListCrmCompaniesSchema,
} from '@/src/schemas/crm-company.schema'
import { CrmCompanyService } from '@/src/services/crm-company.service'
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
  const parsed = ListCrmCompaniesSchema.safeParse({
    icp: searchParams.get('icp') ?? undefined,
  })

  if (!parsed.success) {
    return standardError(
      'VALIDATION_ERROR',
      'Parâmetros inválidos',
      parsed.error.issues,
    )
  }

  const result = await CrmCompanyService.list(
    auth.value.user.id,
    id,
    parsed.data,
    toQueryWindow(page),
  )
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
    'POST /api/workspaces/[id]/crm/companies',
  )
  if (!consent.ok) return handleError(consent.error)

  const { id } = await ctx.params
  const json = await readJsonBody(request, { allowEmpty: true })
  if (!json.ok) return handleError(json.error)
  const body = json.value
  const parsed = CreateCrmCompanySchema.safeParse(body)

  if (!parsed.success) {
    return standardError(
      'VALIDATION_ERROR',
      'Dados inválidos',
      parsed.error.issues,
    )
  }

  const result = await CrmCompanyService.create(
    auth.value.user.id,
    id,
    parsed.data,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value, 201)
})
