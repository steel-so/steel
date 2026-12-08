import 'server-only'
import { emailHtmlToText } from '@/src/lib/crm-email-builder/render'
import { rewriteTrackedLinks } from '@/src/lib/tracked-link-token'
import { campaignTrackedLinkUrl } from './tokens'

/**
 * Points every web link of a campaign e-mail at the audited redirect. Our
 * own endpoints (campaign link, pixel, unsubscribe) and the unsubscribe page
 * keep their own flow.
 */
export function addCampaignLinkTracking(
  html: string,
  recipientId: string,
  baseUrl: string,
): string {
  const base = baseUrl.replace(/\/$/, '')
  return rewriteTrackedLinks(
    html,
    [`${base}/api/`, `${base}/unsubscribe/`],
    (url) => campaignTrackedLinkUrl(baseUrl, recipientId, url),
  )
}

/** HTML and plain text with the tracked links (text is rebuilt from the HTML). */
export function trackCampaignEmail(
  email: { html: string; text: string },
  recipientId: string,
  baseUrl: string,
): { html: string; text: string } {
  const html = addCampaignLinkTracking(email.html, recipientId, baseUrl)
  return {
    html,
    text: html === email.html ? email.text : emailHtmlToText(html),
  }
}
