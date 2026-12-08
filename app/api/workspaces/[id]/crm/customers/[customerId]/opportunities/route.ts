import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { CreateCrmCustomerOpportunitySchema } from '@/src/schemas/crm-customer-growth.schema'
import { CrmCustomerService } from '@/src/services/crm-customer.service'
import { authorizedUser, parseBody } from '@/utils/crm-deals-route'
import { handleError, successResponse } from '@/utils/http-response'

type Params = { params: Promise<{ id: string; customerId: string }> }

export const GET = withAxiom(async (_request: NextRequest, ctx: Params) => {
  const user = await authorizedUser()
  if (!user.ok) return handleError(user.error)

  const { id, customerId } = await ctx.params
  const result = await CrmCustomerService.listOpportunities(
    user.value,
    id,
    customerId,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})

export const POST = withAxiom(async (request: NextRequest, ctx: Params) => {
  const user = await authorizedUser(
    'POST /api/workspaces/[id]/crm/customers/[customerId]/opportunities',
  )
  if (!user.ok) return handleError(user.error)

  const { id, customerId } = await ctx.params
  const body = await parseBody(request, CreateCrmCustomerOpportunitySchema)
  if (!body.ok) return handleError(body.error)

  const result = await CrmCustomerService.createOpportunity(
    user.value,
    id,
    customerId,
    body.value,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value, 201)
})
