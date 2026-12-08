import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { CreateCrmProductRelationSchema } from '@/src/schemas/crm-product-relation.schema'
import { CrmProductRelationService } from '@/src/services/crm-product-relation.service'
import { authorizedUser, parseBody } from '@/utils/crm-deals-route'
import { handleError, successResponse } from '@/utils/http-response'

type Params = { params: Promise<{ id: string; productId: string }> }

export const GET = withAxiom(async (_request: NextRequest, ctx: Params) => {
  const user = await authorizedUser()
  if (!user.ok) return handleError(user.error)

  const { id, productId } = await ctx.params
  const result = await CrmProductRelationService.list(user.value, id, productId)
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})

export const POST = withAxiom(async (request: NextRequest, ctx: Params) => {
  const user = await authorizedUser(
    'POST /api/workspaces/[id]/crm/products/[productId]/relations',
  )
  if (!user.ok) return handleError(user.error)

  const { id, productId } = await ctx.params
  const body = await parseBody(request, CreateCrmProductRelationSchema)
  if (!body.ok) return handleError(body.error)

  const result = await CrmProductRelationService.create(
    user.value,
    id,
    productId,
    body.value,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value, 201)
})
