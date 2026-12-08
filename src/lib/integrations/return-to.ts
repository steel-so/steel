/**
 * Lets an OAuth re-consent started from Ajustes > Integrações come back to
 * that page (instead of the provider's own settings screen) with a toast.
 * The connect route sets the cookie when asked (`?returnTo=integrations`); the
 * callback reads and clears it.
 */

export const INTEGRATIONS_RETURN_COOKIE = 'integrations_return'
export const INTEGRATIONS_RETURN_PARAM = 'returnTo'
export const INTEGRATIONS_RETURN_VALUE = 'integrations'

const COOKIE_PATH = '/api'

export function wantsIntegrationsReturn(
  searchParams: URLSearchParams,
): boolean {
  return (
    searchParams.get(INTEGRATIONS_RETURN_PARAM) === INTEGRATIONS_RETURN_VALUE
  )
}

export function setReturnCookieHeader(): string {
  return `${INTEGRATIONS_RETURN_COOKIE}=1; Path=${COOKIE_PATH}; HttpOnly; Secure; SameSite=Lax; Max-Age=600`
}

export function clearReturnCookieHeader(): string {
  return `${INTEGRATIONS_RETURN_COOKIE}=; Path=${COOKIE_PATH}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
}

/** Page the callback sends the browser to when the cookie is present. */
export function integrationsReturnPath(
  slug: string,
  provider: string,
  status: 'connected' | 'error',
  reason?: string,
): string {
  const query = new URLSearchParams({ reconnect: status, provider })
  if (reason) query.set('reason', reason)
  return `/${slug}/settings/integrations?${query.toString()}`
}
