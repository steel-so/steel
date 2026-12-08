import type { TimelineCategory, TimelineEntry } from '../types'
import {
  clip,
  entry,
  hasAny,
  type TimelineSource,
  windowFilter,
} from './shared'

function whatsappContactFilter(scope: {
  personIds: string[]
  waIds: string[]
}): Record<string, unknown>[] {
  const or: Record<string, unknown>[] = []
  if (hasAny(scope.personIds)) or.push({ crmPersonId: { in: scope.personIds } })
  if (hasAny(scope.waIds)) or.push({ waId: { in: scope.waIds } })
  return or as never[]
}

const EVENT_LABELS: Record<
  string,
  { category: TimelineCategory; summary: string }
> = {
  CLOSED: { category: 'CONVERSATION', summary: 'Conversa encerrada' },
  REOPENED: { category: 'CONVERSATION', summary: 'Conversa reaberta' },
  ASSIGNED: { category: 'CONVERSATION', summary: 'Conversa atribuída' },
  TEAM_CHANGED: {
    category: 'CONVERSATION',
    summary: 'Conversa movida de equipe',
  },
  BUTTON_CLICKED: {
    category: 'CLICK_REPLY',
    summary: 'Clicou em um botão de resposta',
  },
  AI_ACTION: { category: 'CONVERSATION', summary: 'A IA executou uma ação' },
  AI_GUARDRAIL_HANDOFF: {
    category: 'CONVERSATION',
    summary: 'A IA transferiu para um atendente',
  },
}

/**
 * WhatsApp conversations of the person's contacts: the conversation itself
 * (human, chatbot or AI) with the last message as snippet, and its events.
 */
export const whatsappConversationSource: TimelineSource = {
  id: 'whatsapp-conversation',
  entities: ['LEAD', 'PERSON'],
  categories: ['CONVERSATION', 'CLICK_REPLY'],
  async fetch(db, scope, q) {
    const contact = whatsappContactFilter(scope)
    if (contact.length === 0) return []
    const contactWhere = { workspaceId: scope.workspaceId, OR: contact }
    const [conversations, events] = await Promise.all([
      db.whatsAppConversation.findMany({
        where: {
          workspaceId: scope.workspaceId,
          deletedAt: null,
          contact: contactWhere,
          createdAt: windowFilter(q),
        },
        select: {
          id: true,
          createdAt: true,
          aiActive: true,
          aiHandoff: true,
          aiCampaignId: true,
          assignedUserId: true,
          messages: {
            where: { deletedAt: null },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { text: true, direction: true, sentByAi: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: q.limit,
      }),
      db.whatsAppConversationEvent.findMany({
        where: {
          workspaceId: scope.workspaceId,
          conversation: { contact: contactWhere },
          kind: { in: Object.keys(EVENT_LABELS) as never },
          createdAt: windowFilter(q),
        },
        orderBy: { createdAt: 'desc' },
        take: q.limit,
      }),
    ])
    const out: TimelineEntry[] = []
    for (const c of conversations) {
      const automated = c.aiActive || c.aiCampaignId !== null
      const last = c.messages[0]
      out.push(
        entry('whatsapp-conversation', c.id, {
          category: 'CONVERSATION',
          action: automated ? 'conversation.automated' : 'conversation.human',
          summary: automated
            ? 'Conversa no WhatsApp atendida pela IA'
            : 'Conversa no WhatsApp',
          occurredAt: c.createdAt,
          actorId: c.assignedUserId,
          origin: automated ? 'AI' : 'USER',
          actorLabel: automated && !c.assignedUserId ? 'IA' : null,
          source: 'whatsapp',
          snippet: clip(last?.text),
          link: { type: 'CONVERSATION', id: c.id },
        }),
      )
    }
    for (const ev of events) {
      const meta = EVENT_LABELS[ev.kind]
      if (!meta) continue
      out.push(
        entry('whatsapp-conversation', `event:${ev.id}`, {
          category: meta.category,
          action: `conversation.${ev.kind.toLowerCase()}`,
          summary: meta.summary,
          occurredAt: ev.createdAt,
          actorId: ev.actorUserId,
          origin: ev.actorUserId
            ? 'USER'
            : ev.source === 'CONTACT'
              ? 'WEBHOOK'
              : 'AUTOMATION',
          actorLabel: ev.actorUserId
            ? null
            : ev.source === 'CONTACT'
              ? 'Contato'
              : 'Automação WhatsApp',
          source: `whatsapp:${ev.source.toLowerCase()}`,
          snippet: clip(ev.reason),
          link: { type: 'CONVERSATION', id: ev.conversationId },
        }),
      )
    }
    return out
  },
}

/** CONVERSATION: e-mails exchanged with the person or about the opportunity. */
export const emailMessageSource: TimelineSource = {
  id: 'email-message',
  entities: ['PERSON', 'OPPORTUNITY'],
  categories: ['CONVERSATION'],
  async fetch(db, scope, q) {
    const or: Record<string, unknown>[] = []
    if (scope.entityType === 'PERSON' && hasAny(scope.personIds))
      or.push({ personId: { in: scope.personIds } })
    if (scope.entityType === 'OPPORTUNITY' && hasAny(scope.opportunityIds))
      or.push({ opportunityId: { in: scope.opportunityIds } })
    if (or.length === 0) return []
    const rows = await db.crmEmailMessage.findMany({
      where: {
        workspaceId: scope.workspaceId,
        OR: or as never[],
        sentAt: windowFilter(q),
      },
      orderBy: { sentAt: 'desc' },
      take: q.limit,
    })
    return rows.map((m) =>
      entry('email-message', m.id, {
        category: 'CONVERSATION',
        action: m.direction === 'INBOUND' ? 'email.received' : 'email.sent',
        summary:
          m.direction === 'INBOUND'
            ? `E-mail recebido: ${m.subject ?? '(sem assunto)'}`
            : `E-mail enviado: ${m.subject ?? '(sem assunto)'}`,
        occurredAt: m.sentAt,
        actorId: m.direction === 'OUTBOUND' ? m.createdById : null,
        origin: m.direction === 'OUTBOUND' ? 'USER' : 'WEBHOOK',
        actorLabel: m.direction === 'INBOUND' ? m.fromEmail : null,
        source: 'email',
        snippet: clip(m.snippet),
      }),
    )
  },
}
