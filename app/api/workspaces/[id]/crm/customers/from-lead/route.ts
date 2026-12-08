import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { CreateCrmCustomerFromLeadSchema } from '@/src/schemas/crm-customer-record.schema'
import { CrmCustomerService } from '@/src/services/crm-customer.service'
import { authorizedUser, parseBody } from '@/utils/crm-deals-route'
import { handleError, successResponse } from '@/utils/http-response'

type Params = { params: Promise<{ id: string }> }

/** Idempotent: 201 when the customer was created, 200 when it already was. */
export const POST = withAxiom(async (request: NextRequest, ctx: Params) => {
  const user = await authorizedUser(
    'POST /api/workspaces/[id]/crm/customers/from-lead',
  )
  if (!user.ok) return handleError(user.error)

  const { id } = await ctx.params
  const body = await parseBody(request, CreateCrmCustomerFromLeadSchema)
  if (!body.ok) return handleError(body.error)

  const result = await CrmCustomerService.convertLead(
    user.value,
    id,
    body.value,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value, result.value.created ? 201 : 200)
})
