import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import { BETTER_AUTH_URL } from '@/lib/env/server'
import { crmCampaignLinkInvalid } from '@/src/errors'
import { triggerLearnMoreClick } from '@/src/lib/crm-lead-automation-link'
import { clickedLink, isPermanentBounce } from '@/src/lib/crm-newsletter/email'
import {
  isNewsletterTrackedUrl,
  verifyNewsletterTrackedLinkToken,
  WELCOME_LINK_PREFIX,
} from '@/src/lib/crm-newsletter/tracked-links'
import { err, ok, type Result } from '@/src/lib/result'
import {
  isHttpUrl,
  isTestLinkId,
  TEST_LINK_PREFIX,
} from '@/src/lib/tracked-link-token'
import { CrmNewsletterDeliveryRepository } from '@/src/repositories/crm-newsletter-delivery.repository'
import { CrmNewsletterWelcomeRepository } from '@/src/repositories/crm-newsletter-welcome.repository'
import type { ResendWebhookEvent } from '@/src/schemas/crm-campaign.schema'
import { CrmCommunicationBlockService } from './crm-communication-block.service'
import { CrmNewsletterBridge } from './crm-newsletter-bridge.service'

/**
 * Resend webhook events of newsletter issues (ADR 0054). The webhook route
 * asks this service first; `false` means the message is not a newsletter
 * e-mail and the campaign tracking takes over.
 *
 * - delivered / opened / clicked: first time on the recipient; opens and
 *   clicks also stamp the subscriber's `lastOpenedAt` / `lastClickedAt`;
 *   every click is stored with its URL (per-link report). A click implies
 *   an open (images blocked).
 * - bounced: permanent → the address is BOUNCED in every newsletter of the
 *   workspace; temporary → only recorded on the recipient.
 * - complained: the subscriber leaves that newsletter (COMPLAINED).
 */
type ClickOrigin = { ipAddress: string | null; userAgent: string | null }

/** Audited click on a welcome-step e-mail (same rules as an issue). */
async function resolveWelcomeLinkClick(
  deliveryId: string,
  url: string,
  now: Date,
  origin: ClickOrigin,
): Promise<Result<string>> {
  const W = CrmNewsletterWelcomeRepository
  const found = await W.findById(deliveryId)
  if (!found.ok) return found
  if (!found.value) return err(crmCampaignLinkInvalid())
  const delivery = found.value

  const recorded = await W.recordClick({
    deliveryId,
    stepId: delivery.stepId,
    url,
    clickedAt: now,
    ...origin,
  })
  if (!recorded.ok) {
    logger.warn('crm.newsletter.welcome_link_click_not_recorded', {
      component: 'CrmNewsletterTrackingService',
      deliveryId,
    })
    return ok(url)
  }
  const opened = await W.markFirst(deliveryId, 'openedAt', now)
  await W.markFirst(deliveryId, 'clickedAt', now)
  const D = CrmNewsletterDeliveryRepository
  await D.touchSubscriber(delivery.subscriberId, 'lastOpenedAt', now)
  await D.touchSubscriber(delivery.subscriberId, 'lastClickedAt', now)
  const base = { subscriberId: delivery.subscriberId, stepId: delivery.stepId }
  if (opened.ok && opened.value) {
    await CrmNewsletterBridge.emit({ type: 'welcome_opened', ...base })
  }
  triggerLearnMoreClick({
    workspaceId: delivery.workspaceId,
    source: 'newsletter_click',
    refId: delivery.id,
    emails: [delivery.email],
  })
  await CrmNewsletterBridge.emit({
    type: 'welcome_link_clicked',
    ...base,
    deliveryId,
    url,
  })
  return ok(url)
}

export const CrmNewsletterTrackingService = {
  /**
   * Click on a template link of an issue: stores the audited click (who,
   * which link, when, from where), marks the recipient and the subscriber
   * and fires the bridge, then returns the signed destination. Links of a
   * test send have no recipient: only logged.
   */
  async resolveLinkClick(
    token: string,
    url: string,
    now: Date,
    origin: { ipAddress: string | null; userAgent: string | null },
  ): Promise<Result<string>> {
    const recipientId = verifyNewsletterTrackedLinkToken(token, url)
    if (!recipientId || !isHttpUrl(url)) return err(crmCampaignLinkInvalid())
    if (isTestLinkId(recipientId)) {
      auditMutation({
        entity: 'crm_email_link',
        action: 'test_click',
        actorId: recipientId.slice(TEST_LINK_PREFIX.length),
        targetId: url,
        meta: { channel: 'newsletter' },
      })
      return ok(url)
    }

    if (recipientId.startsWith(WELCOME_LINK_PREFIX)) {
      return resolveWelcomeLinkClick(
        recipientId.slice(WELCOME_LINK_PREFIX.length),
        url,
        now,
        origin,
      )
    }

    const R = CrmNewsletterDeliveryRepository
    const found = await R.findById(recipientId)
    if (!found.ok) return found
    if (!found.value) return err(crmCampaignLinkInvalid())
    const recipient = found.value

    const recorded = await R.recordClick({
      issueId: recipient.issueId,
      recipientId,
      url,
      clickedAt: now,
      ipAddress: origin.ipAddress,
      userAgent: origin.userAgent,
    })
    if (!recorded.ok) {
      logger.warn('crm.newsletter.link_click_not_recorded', {
        component: 'CrmNewsletterTrackingService',
        recipientId,
      })
      return ok(url)
    }
    const opened = await R.markFirst(recipientId, 'openedAt', now)
    await R.markFirst(recipientId, 'clickedAt', now)
    await R.touchSubscriber(recipient.subscriberId, 'lastClickedAt', now)
    if (opened.ok && opened.value) {
      await CrmNewsletterBridge.emit({
        type: 'issue_opened',
        subscriberId: recipient.subscriberId,
        issueId: recipient.issueId,
      })
    }
    triggerLearnMoreClick({
      workspaceId: recipient.issue.workspaceId,
      source: 'newsletter_click',
      refId: recipient.id,
      emails: [recipient.email],
    })
    await CrmNewsletterBridge.emit({
      type: 'link_clicked',
      subscriberId: recipient.subscriberId,
      issueId: recipient.issueId,
      recipientId,
      url,
    })
    return ok(url)
  },

  async onEmailEvent(
    event: ResendWebhookEvent,
    now: Date,
  ): Promise<Result<boolean>> {
    const found = await CrmNewsletterDeliveryRepository.findByProviderMessageId(
      event.data.email_id,
    )
    if (!found.ok) return found
    if (!found.value) return ok(false)
    const recipient = found.value
    const R = CrmNewsletterDeliveryRepository
    const at = eventTime(event, now)

    switch (event.type) {
      case 'email.delivered': {
        const marked = await R.markFirst(recipient.id, 'deliveredAt', at)
        if (!marked.ok) return marked
        if (marked.value) {
          await CrmNewsletterBridge.emit({
            type: 'issue_received',
            subscriberId: recipient.subscriberId,
            issueId: recipient.issueId,
          })
        }
        break
      }
      case 'email.opened': {
        const marked = await R.markFirst(recipient.id, 'openedAt', at)
        if (!marked.ok) return marked
        const touched = await R.touchSubscriber(
          recipient.subscriberId,
          'lastOpenedAt',
          at,
        )
        if (!touched.ok) return touched
        if (marked.value) {
          await CrmNewsletterBridge.emit({
            type: 'issue_opened',
            subscriberId: recipient.subscriberId,
            issueId: recipient.issueId,
          })
        }
        break
      }
      case 'email.clicked': {
        const opened = await R.markFirst(recipient.id, 'openedAt', at)
        if (!opened.ok) return opened
        const clicked = await R.markFirst(recipient.id, 'clickedAt', at)
        if (!clicked.ok) return clicked
        const url = clickedLink(event.data)
        // Our own redirect already audited this click (bridge + learn-more).
        if (url && isNewsletterTrackedUrl(url, BETTER_AUTH_URL)) {
          const touched = await R.touchSubscriber(
            recipient.subscriberId,
            'lastClickedAt',
            at,
          )
          if (!touched.ok) return touched
          break
        }
        if (url) {
          const recorded = await R.recordClick({
            issueId: recipient.issueId,
            recipientId: recipient.id,
            url,
            clickedAt: at,
          })
          if (!recorded.ok) return recorded
        }
        const touched = await R.touchSubscriber(
          recipient.subscriberId,
          'lastClickedAt',
          at,
        )
        if (!touched.ok) return touched
        if (opened.value) {
          await CrmNewsletterBridge.emit({
            type: 'issue_opened',
            subscriberId: recipient.subscriberId,
            issueId: recipient.issueId,
          })
        }
        triggerLearnMoreClick({
          workspaceId: recipient.issue.workspaceId,
          source: 'newsletter_click',
          refId: recipient.id,
          emails: [recipient.email],
        })
        await CrmNewsletterBridge.emit({
          type: 'link_clicked',
          subscriberId: recipient.subscriberId,
          issueId: recipient.issueId,
          recipientId: recipient.id,
          url,
        })
        break
      }
      case 'email.bounced': {
        const marked = await R.markFirst(recipient.id, 'bouncedAt', at)
        if (!marked.ok) return marked
        if (isPermanentBounce(event.data)) {
          const bounced = await R.bounceEverywhere(
            recipient.issue.workspaceId,
            recipient.email,
            at,
          )
          if (!bounced.ok) return bounced
          await CrmCommunicationBlockService.autoBlock(
            recipient.issue.workspaceId,
            { email: recipient.email, reason: 'HARD_BOUNCE' },
          )
          logger.info('crm.newsletter.hard_bounce', {
            component: 'CrmNewsletterTrackingService',
            workspaceId: recipient.issue.workspaceId,
            issueId: recipient.issueId,
            subscriptions: bounced.value,
          })
        }
        break
      }
      case 'email.complained': {
        const marked = await R.markFirst(recipient.id, 'complainedAt', at)
        if (!marked.ok) return marked
        const complained = await R.complain(recipient.subscriberId, at)
        if (!complained.ok) return complained
        await CrmCommunicationBlockService.autoBlock(
          recipient.issue.workspaceId,
          { email: recipient.email, reason: 'COMPLAINT' },
        )
        logger.info('crm.newsletter.complaint', {
          component: 'CrmNewsletterTrackingService',
          workspaceId: recipient.issue.workspaceId,
          issueId: recipient.issueId,
        })
        break
      }
      default:
        break
    }
    // A newsletter message: never fall through to the campaigns.
    return ok(true)
  },
}

/** The event's own timestamp when valid (webhooks may arrive late). */
function eventTime(event: ResendWebhookEvent, now: Date): Date {
  const raw = event.created_at ? new Date(event.created_at) : null
  return raw && !Number.isNaN(raw.getTime()) && raw <= now ? raw : now
}
