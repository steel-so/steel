import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { CrmCampaignWhatsAppErrorsService } from '@/src/services/crm-campaign-whatsapp-errors.service'
import { handleError, successResponse } from '@/utils/http-response'

type Params = { params: Promise<{ id: string; campaignId: string }> }

/** WhatsApp failures of the campaign by Meta error code. */
export const GET = withAxiom(async (_request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id, campaignId } = await ctx.params
  const result = await CrmCampaignWhatsAppErrorsService.summary(
    auth.value.user.id,
    id,
    campaignId,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})
