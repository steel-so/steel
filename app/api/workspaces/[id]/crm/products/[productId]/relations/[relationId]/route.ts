import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { UpdateCrmProductRelationSchema } from '@/src/schemas/crm-product-relation.schema'
import { CrmProductRelationService } from '@/src/services/crm-product-relation.service'
import { authorizedUser, parseBody } from '@/utils/crm-deals-route'
import { handleError, successResponse } from '@/utils/http-response'

type Params = {
  params: Promise<{ id: string; productId: string; relationId: string }>
}

export const PATCH = withAxiom(async (request: NextRequest, ctx: Params) => {
  const user = await authorizedUser(
    'PATCH /api/workspaces/[id]/crm/products/[productId]/relations/[relationId]',
  )
  if (!user.ok) return handleError(user.error)

  const { id, productId, relationId } = await ctx.params
  const body = await parseBody(request, UpdateCrmProductRelationSchema)
  if (!body.ok) return handleError(body.error)

  const result = await CrmProductRelationService.update(
    user.value,
    id,
    productId,
    relationId,
    body.value,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})

export const DELETE = withAxiom(async (_request: NextRequest, ctx: Params) => {
  const user = await authorizedUser(
    'DELETE /api/workspaces/[id]/crm/products/[productId]/relations/[relationId]',
  )
  if (!user.ok) return handleError(user.error)

  const { id, productId, relationId } = await ctx.params
  const result = await CrmProductRelationService.remove(
    user.value,
    id,
    productId,
    relationId,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse({ deleted: true })
})
