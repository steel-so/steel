import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { ExportCrmCampaignWhatsAppErrorsQuerySchema } from '@/src/schemas/crm-campaign.schema'
import { CrmCampaignWhatsAppErrorsService } from '@/src/services/crm-campaign-whatsapp-errors.service'
import { handleError, standardError } from '@/utils/http-response'

type Params = { params: Promise<{ id: string; campaignId: string }> }

/** CSV of the failed WhatsApp contacts (optionally one error code). */
export const GET = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const parsed = ExportCrmCampaignWhatsAppErrorsQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams),
  )
  if (!parsed.success) {
    return standardError(
      'VALIDATION_ERROR',
      'Parâmetros inválidos',
      parsed.error.issues,
    )
  }

  const { id, campaignId } = await ctx.params
  const result = await CrmCampaignWhatsAppErrorsService.exportCsv(
    auth.value.user.id,
    id,
    campaignId,
    parsed.data.errorCode,
  )
  if (!result.ok) return handleError(result.error)

  return new Response(result.value.csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="erros-whatsapp-${campaignId}.csv"`,
      'Cache-Control': 'no-store',
      // The file holds only the first rows when the set is larger.
      'X-Truncated': String(result.value.truncated),
    },
  })
})
