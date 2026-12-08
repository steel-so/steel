import { type NextRequest, NextResponse } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import {
  setReturnCookieHeader,
  wantsIntegrationsReturn,
} from '@/src/lib/integrations/return-to'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { CrmGoogleConnectionService } from '@/src/services/crm-google-connection.service'
import { handleError } from '@/utils/http-response'

type Params = { params: Promise<{ id: string }> }

/** Starts the Google OAuth flow: answers with a 302 to Google's consent screen. */
export const GET = withAxiom(async (request: NextRequest, ctx: Params) => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const { id } = await ctx.params
  const result = await CrmGoogleConnectionService.beginConnect(
    auth.value.user.id,
    id,
  )
  if (!result.ok) return handleError(result.error)

  const response = NextResponse.redirect(result.value.authorizeUrl, 302)
  if (wantsIntegrationsReturn(request.nextUrl.searchParams)) {
    response.headers.append('Set-Cookie', setReturnCookieHeader())
  }
  return response
})
