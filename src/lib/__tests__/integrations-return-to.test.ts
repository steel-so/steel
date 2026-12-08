import { describe, expect, it } from 'vitest'
import {
  clearReturnCookieHeader,
  INTEGRATIONS_RETURN_COOKIE,
  integrationsReturnPath,
  setReturnCookieHeader,
  wantsIntegrationsReturn,
} from '@/src/lib/integrations/return-to'

describe('wantsIntegrationsReturn', () => {
  it('is true only for returnTo=integrations', () => {
    expect(
      wantsIntegrationsReturn(new URLSearchParams('returnTo=integrations')),
    ).toBe(true)
    expect(wantsIntegrationsReturn(new URLSearchParams('returnTo=x'))).toBe(
      false,
    )
    expect(wantsIntegrationsReturn(new URLSearchParams())).toBe(false)
  })
})

describe('return cookie headers', () => {
  it('sets a short-lived http-only cookie', () => {
    const header = setReturnCookieHeader()
    expect(header).toContain(`${INTEGRATIONS_RETURN_COOKIE}=1`)
    expect(header).toContain('Max-Age=600')
    expect(header).toContain('HttpOnly')
  })

  it('clears the cookie with Max-Age=0', () => {
    const header = clearReturnCookieHeader()
    expect(header).toContain(`${INTEGRATIONS_RETURN_COOKIE}=;`)
    expect(header).toContain('Max-Age=0')
  })
})

describe('integrationsReturnPath', () => {
  it('builds the settings path without a reason', () => {
    expect(integrationsReturnPath('acme', 'google', 'connected')).toBe(
      '/acme/settings/integrations?reconnect=connected&provider=google',
    )
  })

  it('appends the reason when present', () => {
    expect(integrationsReturnPath('acme', 'google', 'error', 'denied')).toBe(
      '/acme/settings/integrations?reconnect=error&provider=google&reason=denied',
    )
  })
})
