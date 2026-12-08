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
  options: { userAgent?: string } = {},
): Promise<BrowserContext> {
  const token = /better-auth\.session_token=([^;]+)/.exec(cookie)?.[1]
  if (!token) throw new Error('No session token in the cookie header')
  const context = await browser.newContext({
    locale: 'pt-BR',
    userAgent: options.userAgent,
  })
  await context.addCookies([
    { name: 'better-auth.session_token', value: token, url: BASE_URL },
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
