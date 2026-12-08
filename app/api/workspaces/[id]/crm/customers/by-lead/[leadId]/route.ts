import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { CrmCustomerService } from '@/src/services/crm-customer.service'
import { authorizedUser } from '@/utils/crm-deals-route'
import { handleError, successResponse } from '@/utils/http-response'

type Params = { params: Promise<{ id: string; leadId: string }> }

/** The customer a lead became (`null` when it is not one). */
export const GET = withAxiom(async (_request: NextRequest, ctx: Params) => {
  const user = await authorizedUser()
  if (!user.ok) return handleError(user.error)

  const { id, leadId } = await ctx.params
  const result = await CrmCustomerService.findByLead(user.value, id, leadId)
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})
