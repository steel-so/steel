import 'server-only'
import {
  createTrackedLinkToken,
  rewriteTrackedLinks,
  verifyTrackedLinkToken,
} from '@/src/lib/tracked-link-token'

const DOMAIN = 'crm-newsletter-tracked-link:v1'

export function createNewsletterTrackedLinkToken(
  recipientId: string,
  url: string,
): string {
  return createTrackedLinkToken(DOMAIN, recipientId, url)
}

/** Recipient id when the signature covers exactly this destination. */
export function verifyNewsletterTrackedLinkToken(
  token: string,
  url: string,
): string | null {
  return verifyTrackedLinkToken(DOMAIN, token, url)
}

export function newsletterTrackedLinkUrl(
  baseUrl: string,
  recipientId: string,
  url: string,
): string {
  return `${baseUrl.replace(/\/$/, '')}/api/newsletters/l/${createNewsletterTrackedLinkToken(recipientId, url)}?u=${encodeURIComponent(url)}`
}

/**
 * Points every web link of the issue at the audited redirect. The
 * newsletter's own endpoints and pages (unsubscribe, preferences, poll
 * votes, web version) keep their own flow.
 */
export function addNewsletterLinkTracking(
  html: string,
  recipientId: string,
  baseUrl: string,
): string {
  const base = baseUrl.replace(/\/$/, '')
  return rewriteTrackedLinks(
    html,
    [`${base}/api/`, `${base}/newsletter`],
    (url) => newsletterTrackedLinkUrl(baseUrl, recipientId, url),
  )
}

/** Our redirect URLs: the Resend click webhook must not log them twice. */
export function isNewsletterTrackedUrl(url: string, baseUrl: string): boolean {
  return url.startsWith(`${baseUrl.replace(/\/$/, '')}/api/newsletters/l/`)
}
