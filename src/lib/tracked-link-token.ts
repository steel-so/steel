import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { BETTER_AUTH_SECRET } from '@/lib/env/server'

/**
 * Signed token of an audited e-mail link: names the row that received the
 * e-mail and signs the destination, so `/l/<token>?u=<url>` can only follow
 * links we wrote (never an open redirect). Each product signs under its own
 * `domain`. `<id>.<sig(id|url)>`, 128 bits, no expiry.
 */

/** Id prefix of links in test sends: no recipient row, nothing to audit. */
export const TEST_LINK_PREFIX = 'test~'

export const testLinkId = (actorId: string) => `${TEST_LINK_PREFIX}${actorId}`

export const isTestLinkId = (id: string) => id.startsWith(TEST_LINK_PREFIX)

function sign(domain: string, id: string, url: string): string {
  return createHmac('sha256', BETTER_AUTH_SECRET)
    .update(`${domain}:${id}|${url}`)
    .digest('base64url')
    .slice(0, 22)
}

export function createTrackedLinkToken(
  domain: string,
  id: string,
  url: string,
): string {
  return `${id}.${sign(domain, id, url)}`
}

/** Row id when the signature covers exactly this destination. */
export function verifyTrackedLinkToken(
  domain: string,
  token: string,
  url: string,
): string | null {
  const dot = token.lastIndexOf('.')
  if (dot <= 0) return null
  const id = token.slice(0, dot)
  const given = Buffer.from(token.slice(dot + 1))
  const expected = Buffer.from(sign(domain, id, url))
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null
  }
  return id
}

/** Only web links are ever followed by the redirects (never `javascript:`). */
export const isHttpUrl = (url: string) => /^https?:\/\/[^\s]+$/i.test(url)

const HREF = /(<a\b[^>]*?\shref=)(["'])(https?:\/\/[^"']+)\2/gi

/**
 * Points every web link of the e-mail HTML at `build(url)`. Links under any
 * `skipPrefixes` (own endpoints and pages: unsubscribe, preferences, vote…)
 * stay as they are, as do `mailto:`, `tel:` and anchors (never matched).
 * Rendered hrefs are HTML-escaped, hence the `&amp;` round trip.
 */
export function rewriteTrackedLinks(
  html: string,
  skipPrefixes: readonly string[],
  build: (url: string) => string,
): string {
  return html.replace(HREF, (whole, head: string, quote: string, href) => {
    const url = (href as string).replace(/&amp;/g, '&')
    if (skipPrefixes.some((prefix) => url.startsWith(prefix))) return whole
    return `${head}${quote}${build(url).replace(/&/g, '&amp;')}${quote}`
  })
}
