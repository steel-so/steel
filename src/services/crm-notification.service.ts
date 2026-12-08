import type { NotificationKind } from '@prisma/client'
import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import { baseEmailUrl } from '@/lib/base-email-url'
import {
  CRM_DIGEST_NOTIFICATION_KIND,
  CRM_NOTIFICATION_CATALOG,
  type CrmNotificationDefinition,
  type CrmNotificationKindId,
  type CrmNotificationPayloads,
} from '@/src/lib/crm-notification-catalog'
import {
  crmNotificationDayKey,
  crmNotificationDayStart,
  decideDelivery,
  dedupeWindowKey,
  digestCopy,
} from '@/src/lib/crm-notification-policy'
import {
  collectRecipientIds,
  DEFAULT_CRM_NOTIFICATION_LIMITS,
  effectiveRecipientRules,
  needsManagers,
  type ResolvedCrmNotificationLimits,
  resolveChannels,
  resolveCrmNotificationLimits,
} from '@/src/lib/crm-notification-routing'
import { sendCrmNotificationEmail } from '@/src/lib/mail/crm/send-crm-notification'
import { CrmNotificationEventRepository } from '@/src/repositories/crm-notification-event.repository'
import { CrmNotificationLimitsRepository } from '@/src/repositories/crm-notification-limits.repository'
import { CrmNotificationPreferenceRepository } from '@/src/repositories/crm-notification-preference.repository'
import { NotificationRecipientRepository } from '@/src/repositories/notification-recipient.repository'
import { NotificationService } from './notification.service'
import { workspaceAdminIds } from './notification-emitter'

/** What happened to each candidate recipient of one `notify` call. */
export interface CrmNotifyResult {
  /** Delivered now (in-app and/or e-mail). */
  delivered: number
  /** Held by the quiet hours; the worker delivers them later. */
  deferred: number
  /** Over the daily cap: grouped into the day's digest. */
  digested: number
  /** Same (kind, entity, recipient, window) already notified. */
  deduped: number
  /** Muted, kind turned off, workspace switch off or no recipient. */
  skipped: number
}

export type CrmNotifyPayload<K extends CrmNotificationKindId> =
  CrmNotificationPayloads[K] & { workspaceId: string }

export interface CrmReleaseResult {
  released: number
  digested: number
}

const EMPTY: CrmNotifyResult = {
  delivered: 0,
  deferred: 0,
  digested: 0,
  deduped: 0,
  skipped: 0,
}

const RELEASE_BATCH = 200

function logFailure(workspaceId: string, kind: string, reason: unknown) {
  logger.warn(
    'crm_notifications.failed',
    logFields(
      { component: 'CrmNotificationService', workspaceId },
      {
        kind,
        reason: reason instanceof Error ? reason.message : String(reason),
      },
    ),
  )
}

async function loadLimits(
  workspaceId: string,
): Promise<ResolvedCrmNotificationLimits> {
  const row = await CrmNotificationLimitsRepository.find(workspaceId)
  // Fail open: a settings lookup failure must not drop the notice.
  if (!row.ok) return DEFAULT_CRM_NOTIFICATION_LIMITS
  return resolveCrmNotificationLimits(row.value)
}

interface Delivery {
  workspaceId: string
  userId: string
  kind: CrmNotificationKindId
  notificationKind: string
  entityId: string
  windowKey: string
  title: string
  body: string
  href: string | null
  inApp: boolean
  email: boolean
}

async function sendEmailCopy(delivery: Delivery): Promise<void> {
  try {
    const [contacts, workspace] = await Promise.all([
      CrmNotificationEventRepository.listContacts([delivery.userId]),
      CrmNotificationEventRepository.findWorkspaceLabel(delivery.workspaceId),
    ])
    const contact = contacts.ok ? contacts.value[0] : undefined
    if (!contact?.email) return
    await sendCrmNotificationEmail({
      to: contact.email,
      username: contact.name,
      workspaceName:
        workspace.ok && workspace.value ? workspace.value.name : '',
      title: delivery.title,
      body: delivery.body,
      url: `${baseEmailUrl}${delivery.href ?? ''}`,
      idempotencyKey:
        `crm-notification:${delivery.userId}:${delivery.kind}:${delivery.entityId}:${delivery.windowKey}`.slice(
          0,
          256,
        ),
    })
  } catch (error) {
    logFailure(delivery.workspaceId, delivery.kind, error)
  }
}

/** Writes the channels of one notice. Never throws. */
async function deliver(delivery: Delivery): Promise<void> {
  if (delivery.inApp) {
    const created = await NotificationService.notifyUsers({
      workspaceId: delivery.workspaceId,
      userIds: [delivery.userId],
      kind: delivery.notificationKind as NotificationKind,
      title: delivery.title,
      body: delivery.body,
      href: delivery.href ?? undefined,
      dedupeKey: `crm:${delivery.kind}:${delivery.entityId}:${delivery.windowKey}`,
    })
    if (!created.ok) {
      logFailure(delivery.workspaceId, delivery.kind, created.error.code)
    }
  }
  if (delivery.email) await sendEmailCopy(delivery)
}

/**
 * The day's digest: one in-app row that counts the notices held back by the
 * daily cap. Created once (the dedupe key carries the day) and refreshed with
 * the running count, unread again.
 */
async function addToDigest(input: {
  workspaceId: string
  userId: string
  slug: string
  now: Date
}): Promise<void> {
  const counted = await CrmNotificationEventRepository.countDigestedSince(
    input.workspaceId,
    input.userId,
    crmNotificationDayStart(input.now),
  )
  const copy = digestCopy(counted.ok ? Math.max(counted.value, 1) : 1)
  const dedupeKey = `crm-digest:${crmNotificationDayKey(input.now)}`

  const created = await NotificationService.notifyUsers({
    workspaceId: input.workspaceId,
    userIds: [input.userId],
    kind: CRM_DIGEST_NOTIFICATION_KIND as NotificationKind,
    title: copy.title,
    body: copy.body,
    href: `/${input.slug}/inbox`,
    dedupeKey,
  })
  if (!created.ok) {
    logFailure(input.workspaceId, 'DIGEST', created.error.code)
    return
  }
  // Already there from earlier today: bring its count up to date.
  if (created.value === 0) {
    await CrmNotificationEventRepository.refreshDigest({
      workspaceId: input.workspaceId,
      userId: input.userId,
      dedupeKey,
      ...copy,
    })
  }
}

async function deliveredToday(
  workspaceId: string,
  userId: string,
  now: Date,
): Promise<number> {
  const count = await CrmNotificationEventRepository.countDeliveredSince(
    workspaceId,
    userId,
    crmNotificationDayStart(now),
  )
  // Fail open: without the counter the cap cannot apply.
  return count.ok ? count.value : 0
}

/**
 * Single entry of the unified CRM notifications. Resolves the recipients
 * from the kind's rule, drops what the manager turned off, applies each
 * user's preferences (a mandatory kind cannot be muted), dedupes by
 * (kind, entity, recipient, window), then delivers now, holds the notice
 * until the quiet hours end, or groups it in the day's digest when the user is
 * over the daily cap.
 */
export const CrmNotificationService = {
  /**
   * Fire-and-forget safe: it runs after the business write and never throws.
   * Failures are logged and counted as `skipped`.
   */
  async notify<K extends CrmNotificationKindId>(
    kind: K,
    payload: CrmNotifyPayload<K>,
    options: { now?: Date } = {},
  ): Promise<CrmNotifyResult> {
    const result: CrmNotifyResult = { ...EMPTY }
    try {
      const def = CRM_NOTIFICATION_CATALOG[
        kind
      ] as unknown as CrmNotificationDefinition<K>
      const now = options.now ?? new Date()
      const { workspaceId } = payload

      const limits = await loadLimits(workspaceId)
      if (!limits.enabled || limits.disabledKinds.includes(kind)) {
        result.skipped = 1
        return result
      }

      const rules = effectiveRecipientRules(kind, def.defaultRecipients, limits)
      const managerIds = needsManagers(rules)
        ? await workspaceAdminIds(workspaceId)
        : []
      const candidates = collectRecipientIds(rules, payload, managerIds)
      if (candidates.length === 0) return result

      const audience = await NotificationRecipientRepository.resolve(
        workspaceId,
        candidates,
      )
      if (!audience.ok || !audience.value) return result
      const { slug, memberIds } = audience.value
      if (memberIds.length === 0) return result

      const saved = await CrmNotificationPreferenceRepository.listByKind(
        workspaceId,
        kind,
        memberIds,
      )
      const savedByUser = new Map(
        (saved.ok ? saved.value : []).map((row) => [row.userId, row]),
      )

      const copy = def.template(payload)
      const href = `/${slug}${copy.path}`
      const entityId = def.entityId(payload)
      const windowKey = dedupeWindowKey(
        def.dedupeWindow,
        now,
        def.dedupeSuffix?.(payload),
      )
      const mandatory = limits.mandatoryKinds.includes(kind)

      for (const userId of memberIds) {
        const channels = resolveChannels(
          def,
          savedByUser.get(userId),
          mandatory,
        )
        if (!channels.inApp && !channels.email) {
          result.skipped += 1
          continue
        }

        const decision = decideDelivery({
          now,
          urgent: def.urgent,
          quietStart: limits.quietStart,
          quietEnd: limits.quietEnd,
          deliveredToday: await deliveredToday(workspaceId, userId, now),
          dailyCap: limits.dailyCap,
        })

        const recorded = await CrmNotificationEventRepository.createIfAbsent({
          workspaceId,
          userId,
          kind,
          entityId,
          windowKey,
          status:
            decision.action === 'deliver'
              ? 'DELIVERED'
              : decision.action === 'defer'
                ? 'DEFERRED'
                : 'DIGESTED',
          inApp: channels.inApp,
          email: channels.email,
          title: copy.title,
          body: copy.body,
          href,
          deliverAt: decision.action === 'defer' ? decision.deliverAt : null,
          deliveredAt: decision.action === 'deliver' ? now : null,
        })
        if (!recorded.ok) {
          logFailure(workspaceId, kind, recorded.error.code)
          result.skipped += 1
          continue
        }
        if (!recorded.value) {
          result.deduped += 1
          continue
        }

        if (decision.action === 'defer') {
          result.deferred += 1
        } else if (decision.action === 'digest') {
          await addToDigest({ workspaceId, userId, slug, now })
          result.digested += 1
        } else {
          await deliver({
            workspaceId,
            userId,
            kind,
            notificationKind: def.notificationKind,
            entityId,
            windowKey,
            title: copy.title,
            body: copy.body,
            href,
            ...channels,
          })
          result.delivered += 1
        }
      }
      return result
    } catch (error) {
      logFailure(payload.workspaceId, kind, error)
      return { ...result, skipped: result.skipped + 1 }
    }
  },

  /**
   * Worker tick: delivers the notices held by the quiet hours whose end has
   * passed. Each row is claimed first, so two workers never send it twice;
   * one that now exceeds the user's daily cap joins the digest instead.
   */
  async releaseDeferred(
    now: Date = new Date(),
    limit: number = RELEASE_BATCH,
  ): Promise<CrmReleaseResult> {
    const result: CrmReleaseResult = { released: 0, digested: 0 }
    try {
      const due = await CrmNotificationEventRepository.listDue(now, limit)
      if (!due.ok) {
        logFailure('-', 'RELEASE', due.error.code)
        return result
      }

      const limitsByWorkspace = new Map<string, ResolvedCrmNotificationLimits>()
      for (const event of due.value) {
        try {
          let limits = limitsByWorkspace.get(event.workspaceId)
          if (!limits) {
            limits = await loadLimits(event.workspaceId)
            limitsByWorkspace.set(event.workspaceId, limits)
          }

          const audience = await NotificationRecipientRepository.resolve(
            event.workspaceId,
            [event.userId],
          )
          const resolved = audience.ok ? audience.value : null
          const overCap =
            (await deliveredToday(event.workspaceId, event.userId, now)) >=
            limits.dailyCap

          const status = resolved && !overCap ? 'DELIVERED' : 'DIGESTED'
          const claimed = await CrmNotificationEventRepository.claimDeferred(
            event.id,
            status,
            now,
          )
          if (!claimed.ok || !claimed.value) continue

          if (!resolved) continue
          if (status === 'DIGESTED') {
            await addToDigest({
              workspaceId: event.workspaceId,
              userId: event.userId,
              slug: resolved.slug,
              now,
            })
            result.digested += 1
            continue
          }
          await deliver({
            workspaceId: event.workspaceId,
            userId: event.userId,
            kind: event.kind as CrmNotificationKindId,
            notificationKind:
              CRM_NOTIFICATION_CATALOG[event.kind as CrmNotificationKindId]
                ?.notificationKind ?? CRM_DIGEST_NOTIFICATION_KIND,
            entityId: event.entityId,
            windowKey: event.windowKey,
            title: event.title,
            body: event.body,
            href: event.href,
            inApp: event.inApp,
            email: event.email,
          })
          result.released += 1
        } catch (error) {
          logFailure(event.workspaceId, event.kind, error)
        }
      }
    } catch (error) {
      logFailure('-', 'RELEASE', error)
    }
    return result
  },
}
