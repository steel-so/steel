import type { TimelineCategory, TimelineEntry } from '../types'
import {
  anyColumnIn,
  clip,
  entry,
  hasAny,
  inWindow,
  type TimelineSource,
  windowFilter,
} from './shared'

const PERSON_LEAD_ENTITIES = ['LEAD', 'PERSON'] as const

/** Person, lead and e-mail links of the scope as an `OR` of a table's columns. */
function contactFilter(
  scope: {
    personIds: string[]
    leadIds: string[]
    emails: string[]
  },
  columns: { person?: string; lead?: string; email?: string },
) {
  const or: Record<string, unknown>[] = []
  if (columns.person && hasAny(scope.personIds))
    or.push({ [columns.person]: { in: scope.personIds } })
  if (columns.lead && hasAny(scope.leadIds))
    or.push({ [columns.lead]: { in: scope.leadIds } })
  if (columns.email && hasAny(scope.emails))
    or.push({ [columns.email]: { in: scope.emails } })
  return or as never[]
}

/** Multichannel campaigns: delivery, opens, clicks, replies, unsubscribes, cancels. */
export const campaignRecipientSource: TimelineSource = {
  id: 'campaign-recipient',
  entities: PERSON_LEAD_ENTITIES,
  categories: [
    'CAMPAIGN_RECEIVED',
    'CONTENT_ACCESSED',
    'CLICK_REPLY',
    'COMMS_BLOCK_OPTOUT',
    'CANCELLATION',
  ],
  async fetch(db, scope, q) {
    const or = contactFilter(scope, {
      person: 'personId',
      lead: 'leadId',
      email: 'email',
    })
    if (or.length === 0) return []
    const rows = await db.crmCampaignRecipient.findMany({
      where: {
        workspaceId: scope.workspaceId,
        AND: [
          { OR: or },
          anyColumnIn(
            [
              'emailSentAt',
              'emailOpenedAt',
              'emailClickedAt',
              'whatsappSentAt',
              'whatsappReadAt',
              'whatsappClickedAt',
              'whatsappRepliedAt',
              'unsubscribedAt',
              'createdAt',
            ],
            q,
          ),
        ],
      },
      include: {
        campaign: {
          select: { id: true, name: true, status: true, updatedAt: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: q.limit,
    })
    const out: TimelineEntry[] = []
    for (const r of rows) {
      const label = `Automação ${r.campaign.name}`
      const link = {
        type: 'CAMPAIGN' as const,
        id: r.campaign.id,
        label: r.campaign.name,
      }
      const add = (
        key: string,
        category: TimelineCategory,
        action: string,
        summary: string,
        at: Date | null,
        channel: 'email' | 'whatsapp',
        extra: Partial<TimelineEntry> = {},
      ) => {
        if (!inWindow(at, q)) return
        out.push(
          entry('campaign-recipient', `${r.id}:${key}`, {
            category,
            action,
            summary,
            occurredAt: at,
            origin: 'AUTOMATION',
            actorLabel: label,
            source: `campaign:${r.campaign.id}:${channel}`,
            link,
            ...extra,
          }),
        )
      }
      const name = r.campaign.name
      add(
        'email-sent',
        'CAMPAIGN_RECEIVED',
        'campaign.email_received',
        `Recebeu o e-mail da campanha "${name}"`,
        r.emailSentAt,
        'email',
      )
      add(
        'wa-sent',
        'CAMPAIGN_RECEIVED',
        'campaign.whatsapp_received',
        `Recebeu o WhatsApp da campanha "${name}"`,
        r.whatsappSentAt,
        'whatsapp',
      )
      add(
        'email-open',
        'CONTENT_ACCESSED',
        'campaign.email_opened',
        `Abriu o e-mail da campanha "${name}"`,
        r.emailOpenedAt,
        'email',
      )
      add(
        'wa-read',
        'CONTENT_ACCESSED',
        'campaign.whatsapp_read',
        `Leu o WhatsApp da campanha "${name}"`,
        r.whatsappReadAt,
        'whatsapp',
      )
      add(
        'email-click',
        'CLICK_REPLY',
        'campaign.email_clicked',
        `Clicou no e-mail da campanha "${name}"`,
        r.emailClickedAt,
        'email',
      )
      add(
        'wa-click',
        'CLICK_REPLY',
        'campaign.whatsapp_clicked',
        `Clicou no WhatsApp da campanha "${name}"`,
        r.whatsappClickedAt,
        'whatsapp',
      )
      add(
        'wa-reply',
        'CLICK_REPLY',
        'campaign.whatsapp_replied',
        `Respondeu a campanha "${name}" no WhatsApp`,
        r.whatsappRepliedAt,
        'whatsapp',
        {
          link: r.conversationId
            ? { type: 'CONVERSATION', id: r.conversationId, label: name }
            : link,
        },
      )
      add(
        'unsub',
        'COMMS_BLOCK_OPTOUT',
        'campaign.unsubscribed',
        `Descadastrou-se pela campanha "${name}"`,
        r.unsubscribedAt,
        'email',
      )
      const pending =
        (r.emailStatus === 'PENDING' || r.whatsappStatus === 'PENDING') &&
        r.campaign.status === 'CANCELED'
      if (pending) {
        add(
          'canceled',
          'CANCELLATION',
          'campaign.send_canceled',
          `Envio da campanha "${name}" cancelado`,
          r.campaign.updatedAt,
          'email',
        )
      }
    }
    return out
  },
}

/** Classic e-mail campaigns. */
export const emailCampaignRecipientSource: TimelineSource = {
  id: 'email-campaign-recipient',
  entities: PERSON_LEAD_ENTITIES,
  categories: ['CAMPAIGN_RECEIVED'],
  async fetch(db, scope, q) {
    const or = contactFilter(scope, { person: 'personId', email: 'email' })
    if (or.length === 0) return []
    const rows = await db.crmEmailCampaignRecipient.findMany({
      where: {
        campaign: { workspaceId: scope.workspaceId },
        OR: or,
        status: 'SENT',
        sentAt: windowFilter(q),
      },
      include: { campaign: { select: { id: true, subject: true } } },
      orderBy: { sentAt: 'desc' },
      take: q.limit,
    })
    return rows.flatMap((r) =>
      r.sentAt
        ? [
            entry('email-campaign-recipient', r.id, {
              category: 'CAMPAIGN_RECEIVED' as const,
              action: 'email_campaign.received',
              summary: `Recebeu o e-mail "${r.campaign.subject}"`,
              occurredAt: r.sentAt,
              origin: 'AUTOMATION',
              actorLabel: 'Automação Campanha de e-mail',
              source: `email-campaign:${r.campaign.id}`,
              link: {
                type: 'CAMPAIGN' as const,
                id: r.campaign.id,
                label: r.campaign.subject,
              },
            }),
          ]
        : [],
    )
  },
}

/** Newsletter: subscription (capture), editions received/opened/clicked, unsubscribe. */
export const newsletterSource: TimelineSource = {
  id: 'newsletter',
  entities: PERSON_LEAD_ENTITIES,
  categories: [
    'CAPTURE',
    'CAMPAIGN_RECEIVED',
    'CONTENT_ACCESSED',
    'CLICK_REPLY',
    'COMMS_BLOCK_OPTOUT',
  ],
  async fetch(db, scope, q) {
    const or = contactFilter(scope, { person: 'personId', email: 'email' })
    if (or.length === 0) return []
    const subscribers = await db.crmNewsletterSubscriber.findMany({
      where: { workspaceId: scope.workspaceId, OR: or },
      include: { newsletter: { select: { id: true, name: true } } },
      take: 50,
    })
    if (subscribers.length === 0) return []
    const ids = subscribers.map((s) => s.id)
    const [deliveries, clicks] = await Promise.all([
      db.crmNewsletterIssueRecipient.findMany({
        where: {
          subscriberId: { in: ids },
          ...anyColumnIn(['sentAt', 'openedAt', 'unsubscribedAt'], q),
        },
        include: {
          issue: {
            select: { id: true, subject: true, newsletterId: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: q.limit,
      }),
      db.crmNewsletterLinkClick.findMany({
        where: {
          recipient: { subscriberId: { in: ids } },
          clickedAt: windowFilter(q),
        },
        include: {
          issue: { select: { id: true, subject: true, newsletterId: true } },
        },
        orderBy: { clickedAt: 'desc' },
        take: q.limit,
      }),
    ])
    const out: TimelineEntry[] = []
    for (const s of subscribers) {
      const link = {
        type: 'NEWSLETTER' as const,
        id: s.newsletter.id,
        label: s.newsletter.name,
      }
      if (inWindow(s.createdAt, q)) {
        out.push(
          entry('newsletter', `subscribed:${s.id}`, {
            category: 'CAPTURE',
            action: 'newsletter.subscribed',
            summary: `Inscreveu-se na newsletter "${s.newsletter.name}"`,
            occurredAt: s.createdAt,
            origin:
              s.source === 'IMPORT'
                ? 'IMPORT'
                : s.source === 'API'
                  ? 'API'
                  : s.source === 'MANUAL'
                    ? 'USER'
                    : 'WEBHOOK',
            actorLabel: s.source === 'MANUAL' ? null : 'Inscrição pública',
            source: `newsletter:${s.source.toLowerCase()}${s.sourceRef ? `:${s.sourceRef}` : ''}`,
            after: { consentAt: s.consentAt?.toISOString() ?? null },
            link,
          }),
        )
      }
      if (s.unsubscribedAt && inWindow(s.unsubscribedAt, q)) {
        out.push(
          entry('newsletter', `unsubscribed:${s.id}`, {
            category: 'COMMS_BLOCK_OPTOUT',
            action: 'newsletter.unsubscribed',
            summary: `Saiu da newsletter "${s.newsletter.name}"`,
            occurredAt: s.unsubscribedAt,
            origin: 'WEBHOOK',
            actorLabel: 'Titular',
            source: `newsletter:${s.newsletter.id}`,
            snippet: s.unsubscribeReason,
            link,
          }),
        )
      }
    }
    const newsletterName = new Map(
      subscribers.map((s) => [s.newsletter.id, s.newsletter.name]),
    )
    for (const d of deliveries) {
      const link = {
        type: 'NEWSLETTER' as const,
        id: d.issue.newsletterId,
        label: newsletterName.get(d.issue.newsletterId),
      }
      const label = `Automação ${newsletterName.get(d.issue.newsletterId) ?? 'Newsletter'}`
      const add = (
        key: string,
        category: TimelineCategory,
        action: string,
        summary: string,
        at: Date | null,
      ) => {
        if (!inWindow(at, q)) return
        out.push(
          entry('newsletter', `${d.id}:${key}`, {
            category,
            action,
            summary,
            occurredAt: at,
            origin: 'AUTOMATION',
            actorLabel: label,
            source: `newsletter-issue:${d.issue.id}`,
            link,
          }),
        )
      }
      add(
        'sent',
        'CAMPAIGN_RECEIVED',
        'newsletter.received',
        `Recebeu a edição "${d.issue.subject}"`,
        d.sentAt,
      )
      add(
        'opened',
        'CONTENT_ACCESSED',
        'newsletter.opened',
        `Abriu a edição "${d.issue.subject}"`,
        d.openedAt,
      )
    }
    for (const c of clicks) {
      out.push(
        entry('newsletter', `click:${c.id}`, {
          category: 'CLICK_REPLY',
          action: 'newsletter.clicked',
          summary: `Clicou em um link da edição "${c.issue.subject}"`,
          occurredAt: c.clickedAt,
          origin: 'WEBHOOK',
          actorLabel: 'Destinatário',
          source: `newsletter-issue:${c.issue.id}`,
          snippet: clip(c.url, 200),
        }),
      )
    }
    return out
  },
}

/** WhatsApp broadcasts received. */
export const broadcastSource: TimelineSource = {
  id: 'broadcast',
  entities: PERSON_LEAD_ENTITIES,
  categories: ['CAMPAIGN_RECEIVED'],
  async fetch(db, scope, q) {
    const contact: Record<string, unknown>[] = []
    if (hasAny(scope.personIds))
      contact.push({ crmPersonId: { in: scope.personIds } })
    if (hasAny(scope.waIds)) contact.push({ waId: { in: scope.waIds } })
    if (contact.length === 0) return []
    const rows = await db.whatsAppBroadcastRecipient.findMany({
      where: {
        sentAt: windowFilter(q),
        contact: { workspaceId: scope.workspaceId, OR: contact as never[] },
        broadcastList: { workspaceId: scope.workspaceId },
      },
      include: { broadcastList: { select: { id: true, name: true } } },
      orderBy: { sentAt: 'desc' },
      take: q.limit,
    })
    return rows.flatMap((r) =>
      r.sentAt
        ? [
            entry('broadcast', r.id, {
              category: 'CAMPAIGN_RECEIVED' as const,
              action: 'broadcast.received',
              summary: `Recebeu a transmissão "${r.broadcastList.name}" no WhatsApp`,
              occurredAt: r.sentAt,
              origin: 'AUTOMATION',
              actorLabel: `Automação ${r.broadcastList.name}`,
              source: `broadcast:${r.broadcastList.id}`,
              link: {
                type: 'CAMPAIGN' as const,
                id: r.broadcastList.id,
                label: r.broadcastList.name,
              },
            }),
          ]
        : [],
    )
  },
}

/** CONTENT_ACCESSED: site visits and form submissions attributed to a campaign. */
export const campaignConversionSource: TimelineSource = {
  id: 'campaign-conversion',
  entities: PERSON_LEAD_ENTITIES,
  categories: ['CONTENT_ACCESSED'],
  async fetch(db, scope, q) {
    const or = contactFilter(scope, { person: 'personId', lead: 'leadId' })
    if (or.length === 0) return []
    const rows = await db.crmCampaignConversion.findMany({
      where: {
        campaign: { workspaceId: scope.workspaceId },
        OR: or,
        createdAt: windowFilter(q),
      },
      include: { campaign: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
    })
    return rows.map((c) => {
      const form =
        c.kind === 'FORM_SUBMISSION' || c.kind === 'SITE_FORM_SUBMISSION'
      return entry('campaign-conversion', c.id, {
        category: 'CONTENT_ACCESSED',
        action: form ? 'form.submitted' : 'page.viewed',
        summary: form
          ? `Enviou um formulário (campanha "${c.campaign.name}")`
          : `Visitou uma página (campanha "${c.campaign.name}")`,
        occurredAt: c.createdAt,
        origin: 'WEBHOOK',
        actorLabel: 'Visitante',
        source: c.siteId ? `site:${c.siteId}` : `campaign:${c.campaign.id}`,
        link: { type: 'CAMPAIGN', id: c.campaign.id, label: c.campaign.name },
      })
    })
  },
}

/** LIST_MEMBERSHIP: lists the contact belongs to (removals come from the event table). */
export const mailingListSource: TimelineSource = {
  id: 'mailing-list',
  entities: PERSON_LEAD_ENTITIES,
  categories: ['LIST_MEMBERSHIP'],
  async fetch(db, scope, q) {
    const or = contactFilter(scope, { person: 'personId', email: 'email' })
    if (or.length === 0) return []
    const rows = await db.crmMailingListMember.findMany({
      where: {
        mailingList: { workspaceId: scope.workspaceId, deletedAt: null },
        OR: or,
        createdAt: windowFilter(q),
      },
      include: { mailingList: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
    })
    return rows.map((m) =>
      entry('mailing-list', m.id, {
        category: 'LIST_MEMBERSHIP',
        action: 'list.added',
        summary: `Incluído na lista "${m.mailingList.name}"`,
        occurredAt: m.createdAt,
        origin: 'USER',
        source: `list:${m.mailingList.id}`,
        after: { list: m.mailingList.name },
        link: { type: 'LIST', id: m.mailingList.id, label: m.mailingList.name },
        dedupeKey: `LIST_ADDED:${m.id}`,
      }),
    )
  },
}
