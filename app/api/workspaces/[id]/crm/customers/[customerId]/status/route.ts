import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { SetCrmCustomerStatusSchema } from '@/src/schemas/crm-customer-record.schema'
import { CrmCustomerService } from '@/src/services/crm-customer.service'
import { authorizedUser, parseBody } from '@/utils/crm-deals-route'
import { handleError, successResponse } from '@/utils/http-response'

type Params = { params: Promise<{ id: string; customerId: string }> }

/** Manual toggle: inactivating asks for a reason. */
export const PATCH = withAxiom(async (request: NextRequest, ctx: Params) => {
  const user = await authorizedUser(
    'PATCH /api/workspaces/[id]/crm/customers/[customerId]/status',
  )
  if (!user.ok) return handleError(user.error)

  const { id, customerId } = await ctx.params
  const body = await parseBody(request, SetCrmCustomerStatusSchema)
  if (!body.ok) return handleError(body.error)

  const result = await CrmCustomerService.setStatus(
    user.value,
    id,
    customerId,
    body.value,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})
