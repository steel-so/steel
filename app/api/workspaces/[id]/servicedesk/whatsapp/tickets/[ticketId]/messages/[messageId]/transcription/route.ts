import type { NextRequest } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { SdWhatsappService } from '@/src/services/sd-whatsapp.service'
import { handleError, successResponse } from '@/utils/http-response'

type Params = {
  params: Promise<{ id: string; ticketId: string; messageId: string }>
}

/** Transcribes one audio of the ticket's conversation; the text arrives by SSE. */
export const POST = withAxiom(async (_request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id, ticketId, messageId } = await ctx.params
  const result = await SdWhatsappService.transcribe(
    auth.value.user.id,
    id,
    ticketId,
    messageId,
  )
  if (!result.ok) return handleError(result.error)

  return successResponse(result.value)
})
