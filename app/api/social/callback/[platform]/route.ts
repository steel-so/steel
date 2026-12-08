import { type NextRequest, NextResponse } from 'next/server'
import { withAxiom } from '@/lib/axiom/server'
import { BETTER_AUTH_URL } from '@/lib/env/server'
import { getAuthSession } from '@/src/lib/auth-session'
import {
  clearReturnCookieHeader,
  INTEGRATIONS_RETURN_COOKIE,
  integrationsReturnPath,
} from '@/src/lib/integrations/return-to'
import { CrmSocialConnectionService } from '@/src/services/crm-social.service'

const PKCE_COOKIE = 'social_pkce'

/** Sem slug conhecido (ex.: `state` inválido), volta para a home autenticada. */
function redirectToSettings(
  slug: string | null,
  status: 'connected' | 'error',
  reason?: string,
  toIntegrations = false,
) {
  const url =
    slug && toIntegrations
      ? new URL(
          integrationsReturnPath(slug, 'social', status, reason),
          BETTER_AUTH_URL,
        )
      : slug
        ? new URL(`/${slug}/settings/social`, BETTER_AUTH_URL)
        : new URL('/', BETTER_AUTH_URL)
  if (!toIntegrations) {
    url.searchParams.set('social', status)
    if (reason) url.searchParams.set('reason', reason)
  }
  const response = NextResponse.redirect(url, 302)
  response.headers.append('Set-Cookie', clearReturnCookieHeader())
  response.headers.append(
    'Set-Cookie',
    `${PKCE_COOKIE}=; Path=/api/social/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
  )
  return response
}

export const GET = withAxiom(async (request: NextRequest) => {
  const auth = await getAuthSession()
  if (!auth.ok) {
    return Response.redirect(
      new URL('/sign-in', BETTER_AUTH_URL).toString(),
      302,
    )
  }

  const searchParams = request.nextUrl.searchParams
  const state = searchParams.get('state')
  const code = searchParams.get('code')
  const oauthError = searchParams.get('error')

  if (oauthError || !state || !code) {
    return redirectToSettings(null, 'error', oauthError ?? 'missing_params')
  }

  const pkceVerifier = request.cookies.get(PKCE_COOKIE)?.value ?? null
  const toIntegrations = request.cookies.has(INTEGRATIONS_RETURN_COOKIE)

  const result = await CrmSocialConnectionService.completeConnect(
    auth.value.user.id,
    state,
    code,
    pkceVerifier,
  )

  if (!result.ok) {
    return redirectToSettings(null, 'error', result.error.code)
  }

  return redirectToSettings(
    result.value.workspaceSlug,
    'connected',
    undefined,
    toIntegrations,
  )
})
