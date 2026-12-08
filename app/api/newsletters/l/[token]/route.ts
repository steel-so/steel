import { type NextRequest, NextResponse } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { CrmNewsletterTrackingService } from '@/src/services/crm-newsletter-tracking.service'
import { handleError } from '@/utils/http-response'

type Params = { params: Promise<{ token: string }> }

/**
 * Public redirect of the template links of a newsletter e-mail (no session).
 * The token signs the recipient and the destination in `u`, so only links we
 * wrote can be followed. Records the audited click and redirects.
 */
export const GET = withAxiom(async (request: NextRequest, ctx: Params) => {
  const ipAddress = request.headers
    .get('x-forwarded-for')
    ?.split(',')[0]
    ?.trim()
  const limit = await consume(apiLimiter, `ip:${ipAddress ?? 'unknown'}`)
  if (!limit.ok) return handleError(limit.error)

  const { token } = await ctx.params
  const url = request.nextUrl.searchParams.get('u') ?? ''
  const result = await CrmNewsletterTrackingService.resolveLinkClick(
    token,
    url,
    new Date(),
    {
      ipAddress: ipAddress || null,
      userAgent: request.headers.get('user-agent')?.slice(0, 500) ?? null,
    },
  )
  if (!result.ok) return handleError(result.error)

  return NextResponse.redirect(result.value, 302)
})
