import { createHash } from 'node:crypto'
import {
  type EmitWorkflowTriggerInput,
  emitWorkflowTrigger,
} from '@/src/lib/crm-workflow/emit'
import type { CrmWorkflowSystemTriggerType } from '@/src/lib/crm-workflow/triggers'
import type { BridgeSubscriber } from '@/src/repositories/crm-newsletter-bridge.repository'
import type { NewsletterBridgeEvent } from '@/src/services/crm-newsletter-bridge.service'

type NewsletterTrigger = {
  kind: CrmWorkflowSystemTriggerType
  input: EmitWorkflowTriggerInput
}

const hash = (value: string) =>
  createHash('sha1').update(value).digest('hex').slice(0, 16)

/**
 * The automation trigger a newsletter bridge event stands for (pure): the
 * issue and welcome e-mails count as deliveries, opens, clicks, and the
 * WhatsApp read receipt of an issue. Events with no trigger (subscribe,
 * unsubscribe, confirmation) return null: they have their own newsletter
 * triggers.
 */
export function newsletterTriggerFor(
  event: NewsletterBridgeEvent,
  subscriber: Pick<
    BridgeSubscriber,
    'id' | 'workspaceId' | 'newsletterId' | 'email'
  >,
  personId: string | null,
  at: Date = new Date(),
): NewsletterTrigger | null {
  const base = {
    workspaceId: subscriber.workspaceId,
    entityId: subscriber.id,
    personId,
    email: subscriber.email,
    source: 'newsletter' as const,
    occurredAt: at,
  }
  const subject = (id: string, kind: 'issue' | 'welcome') =>
    kind === 'issue' ? { issueId: id } : { welcomeStepId: id }
  const ref = (scope: string, id: string, stage: string) =>
    `newsletter:${subscriber.id}:${scope}:${id}:${stage}`

  switch (event.type) {
    case 'issue_received':
      return {
        kind: 'message-delivered',
        input: {
          ...base,
          refId: ref('issue', event.issueId, 'delivered'),
          channel: 'EMAIL',
          data: {
            newsletterId: subscriber.newsletterId,
            ...subject(event.issueId, 'issue'),
          },
        },
      }
    case 'welcome_received':
      return {
        kind: 'message-delivered',
        input: {
          ...base,
          refId: ref('welcome', event.stepId, 'delivered'),
          channel: 'EMAIL',
          data: {
            newsletterId: subscriber.newsletterId,
            ...subject(event.stepId, 'welcome'),
          },
        },
      }
    case 'issue_opened':
      return {
        kind: 'email-opened',
        input: {
          ...base,
          refId: ref('issue', event.issueId, 'opened'),
          channel: 'EMAIL',
          data: {
            newsletterId: subscriber.newsletterId,
            ...subject(event.issueId, 'issue'),
          },
        },
      }
    case 'welcome_opened':
      return {
        kind: 'email-opened',
        input: {
          ...base,
          refId: ref('welcome', event.stepId, 'opened'),
          channel: 'EMAIL',
          data: {
            newsletterId: subscriber.newsletterId,
            ...subject(event.stepId, 'welcome'),
          },
        },
      }
    case 'link_clicked':
      return {
        kind: 'link-clicked',
        input: {
          ...base,
          refId: ref(
            'issue',
            event.issueId,
            `clicked:${hash(event.url ?? '')}`,
          ),
          channel: 'EMAIL',
          data: {
            url: event.url,
            newsletterId: subscriber.newsletterId,
            ...subject(event.issueId, 'issue'),
          },
        },
      }
    case 'welcome_link_clicked':
      return {
        kind: 'link-clicked',
        input: {
          ...base,
          refId: ref(
            'welcome',
            event.stepId,
            `clicked:${hash(event.url ?? '')}`,
          ),
          channel: 'EMAIL',
          data: {
            url: event.url,
            newsletterId: subscriber.newsletterId,
            ...subject(event.stepId, 'welcome'),
          },
        },
      }
    case 'issue_whatsapp_read':
      return {
        kind: 'message-read',
        input: {
          ...base,
          refId: ref('issue', event.issueId, 'whatsapp-read'),
          channel: 'WHATSAPP',
          data: {
            newsletterId: subscriber.newsletterId,
            ...subject(event.issueId, 'issue'),
          },
        },
      }
    default:
      return null
  }
}

/** One-line hook of the newsletter bridge: never throws. */
export async function emitNewsletterBridgeTrigger(
  event: NewsletterBridgeEvent,
  subscriber: Parameters<typeof newsletterTriggerFor>[1],
  personId: string | null,
): Promise<void> {
  const trigger = newsletterTriggerFor(event, subscriber, personId)
  if (trigger) await emitWorkflowTrigger(trigger.kind, trigger.input)
}
