import { type Browser, type BrowserContext, chromium } from 'playwright-core'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

/**
 * Chromium helpers for e2e tests that need a real page (clicks, navigation)
 * against `next start`, in the same shape as the CSP hydration test.
 */

export function launchBrowser(): Promise<Browser> {
  return chromium.launch()
}

/** A context signed in as the user of `cookie` (the `set-cookie` of sign-in). */
export async function signedInContext(
  browser: Browser,
  cookie: string,
): Promise<BrowserContext> {
  const token = /better-auth\.session_token=([^;]+)/.exec(cookie)?.[1]
  if (!token) throw new Error('No session token in the sign-in cookie')
  const context = await browser.newContext()
  await context.addCookies([
    { name: 'better-auth.session_token', value: token, url: BASE_URL },
    // The cookie banner would sit on top of the page and eat clicks.
    { name: 'nx_cookie_consent', value: 'rejected', url: BASE_URL },
  ])
  return context
}

/**
 * Every page the context opens from now on (a popup or a new tab): call it
 * after the first page exists; a button that "leaves the platform" shows up
 * here.
 */
export function trackExtraPages(context: BrowserContext): string[] {
  const opened: string[] = []
  context.on('page', (page) => {
    opened.push(page.url())
  })
  return opened
}

export const isInsideApp = (url: string): boolean =>
  new URL(url).origin === new URL(BASE_URL).origin
