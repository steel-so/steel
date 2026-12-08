import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { UpdateCrmCustomerSchema } from '@/src/schemas/crm-customer-record.schema'
import { CrmCustomerService } from '@/src/services/crm-customer.service'
import { authorizedUser, parseBody } from '@/utils/crm-deals-route'
import { handleError, successResponse } from '@/utils/http-response'

type Params = { params: Promise<{ id: string; customerId: string }> }

export const GET = withAxiom(async (_request: NextRequest, ctx: Params) => {
  const user = await authorizedUser()
  if (!user.ok) return handleError(user.error)

  const { id, customerId } = await ctx.params
  const result = await CrmCustomerService.getRecord(user.value, id, customerId)
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})

export const PATCH = withAxiom(async (request: NextRequest, ctx: Params) => {
  const user = await authorizedUser(
    'PATCH /api/workspaces/[id]/crm/customers/[customerId]',
  )
  if (!user.ok) return handleError(user.error)

  const { id, customerId } = await ctx.params
  const body = await parseBody(request, UpdateCrmCustomerSchema)
  if (!body.ok) return handleError(body.error)

  const result = await CrmCustomerService.updateRecord(
    user.value,
    id,
    customerId,
    body.value,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})

export const DELETE = withAxiom(async (_request: NextRequest, ctx: Params) => {
  const user = await authorizedUser(
    'DELETE /api/workspaces/[id]/crm/customers/[customerId]',
  )
  if (!user.ok) return handleError(user.error)

  const { id, customerId } = await ctx.params
  const result = await CrmCustomerService.removeRecord(
    user.value,
    id,
    customerId,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse({ deleted: true })
})
