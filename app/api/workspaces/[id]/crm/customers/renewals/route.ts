import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { ListCrmRenewalsSchema } from '@/src/schemas/crm-customer-growth.schema'
import { CrmCustomerService } from '@/src/services/crm-customer.service'
import { authorizedUser, parseQuery } from '@/utils/crm-deals-route'
import { handleError, successResponse } from '@/utils/http-response'

type Params = { params: Promise<{ id: string }> }

export const GET = withAxiom(async (request: NextRequest, ctx: Params) => {
  const user = await authorizedUser()
  if (!user.ok) return handleError(user.error)

  const query = parseQuery(request, ListCrmRenewalsSchema)
  if (!query.ok) return handleError(query.error)

  const { id } = await ctx.params
  const result = await CrmCustomerService.listRenewals(
    user.value,
    id,
    query.value,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})
