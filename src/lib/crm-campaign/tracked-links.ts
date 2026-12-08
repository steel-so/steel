import 'server-only'
import { campaignTrackedLinkUrl } from './tokens'

const HREF = /(<a\b[^>]*?\shref=)(["'])(https?:\/\/[^"']+)\2/gi

/**
 * Points every web link of the template at the audited click redirect.
 * Links to our own `/api/` endpoints (campaign link, unsubscribe, pixel)
 * already have their own tracking and stay untouched, as do `mailto:`, `tel:`
 * and anchors (not matched). Hrefs in the rendered HTML are HTML-escaped,
 * hence the `&amp;` round trip.
 */
export function addCampaignLinkTracking(
  html: string,
  recipientId: string,
  baseUrl: string,
): string {
  const own = `${baseUrl.replace(/\/$/, '')}/api/`
  return html.replace(HREF, (whole, head: string, quote: string, href) => {
    const url = (href as string).replace(/&amp;/g, '&')
    if (url.startsWith(own)) return whole
    const tracked = campaignTrackedLinkUrl(baseUrl, recipientId, url)
    return `${head}${quote}${tracked.replace(/&/g, '&amp;')}${quote}`
  })
}
