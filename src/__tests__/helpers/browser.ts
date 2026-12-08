import { type Browser, type BrowserContext, chromium } from 'playwright-core'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

export function launchBrowser(): Promise<Browser> {
  return chromium.launch()
}

/**
 * A browser context signed in as `cookie`'s user (the `set-cookie` header of
 * `createAuthenticatedUser`), with the cookie banner already answered so it
 * never covers the page under test.
 */
export async function signedInContext(
  browser: Browser,
  cookie: string,
): Promise<BrowserContext> {
  const token = /better-auth\.session_token=([^;]+)/.exec(cookie)?.[1]
  if (!token) throw new Error('No session token in the cookie header')
  const context = await browser.newContext({ locale: 'pt-BR' })
  await context.addCookies([
    { name: 'better-auth.session_token', value: token, url: BASE_URL },
    { name: 'nx_cookie_consent', value: 'rejected', url: BASE_URL },
  ])
  return context
}
