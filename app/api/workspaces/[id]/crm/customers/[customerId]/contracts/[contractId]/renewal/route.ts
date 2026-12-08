import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { UpdateCrmRenewalStatusSchema } from '@/src/schemas/crm-customer-growth.schema'
import { CrmCustomerService } from '@/src/services/crm-customer.service'
import { authorizedUser, parseBody } from '@/utils/crm-deals-route'
import { handleError, successResponse } from '@/utils/http-response'

type Params = {
  params: Promise<{ id: string; customerId: string; contractId: string }>
}

export const PATCH = withAxiom(async (request: NextRequest, ctx: Params) => {
  const user = await authorizedUser(
    'PATCH /api/workspaces/[id]/crm/customers/[customerId]/contracts/[contractId]/renewal',
  )
  if (!user.ok) return handleError(user.error)

  const { id, customerId, contractId } = await ctx.params
  const body = await parseBody(request, UpdateCrmRenewalStatusSchema)
  if (!body.ok) return handleError(body.error)

  const result = await CrmCustomerService.setRenewalStatus(
    user.value,
    id,
    customerId,
    contractId,
    body.value,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})
