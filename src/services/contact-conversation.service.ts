import 'server-only'
import type { WhatsAppConnection, WhatsAppContact } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { validationError, whatsappConnectionNotFound } from '@/src/errors'
import { toStoredPhone } from '@/src/lib/phone-br'
import { err, ok, type Result } from '@/src/lib/result'
import { whatsappCandidates } from '@/src/lib/servicedesk/document'
import { isLeadWhatsAppPhone } from '@/src/lib/whatsapp/lead-contact'
import { CrmTimelineService } from '@/src/lib/crm-timeline'
import { WhatsAppConnectionRepository } from '@/src/repositories/whatsapp-connection.repository'
import { WhatsAppContactRepository } from '@/src/repositories/whatsapp-contact.repository'
import { assertModuleMember } from './authz'
import { CrmCommunicationBlockService } from './crm-communication-block.service'
import { WhatsAppContactBlockService } from './whatsapp-contact-block.service'
import { WhatsAppConversationService } from './whatsapp-conversation.service'

export type ContactTimelineSubject =
  | { leadId: string }
  | { personId: string }
  | { companyId: string }
  | { opportunityId: string }

function timelineEntity(subject: ContactTimelineSubject) {
  if ('leadId' in subject) return { type: 'LEAD', id: subject.leadId } as const
  if ('personId' in subject) {
    return { type: 'PERSON', id: subject.personId } as const
  }
  if ('companyId' in subject) {
    return { type: 'COMPANY', id: subject.companyId } as const
  }
  return { type: 'OPPORTUNITY', id: subject.opportunityId } as const
}

/**
 * Puts a started call or WhatsApp conversation on the history of the record
 * it came from, through the unified CRM timeline. Best effort: `record`
 * never throws.
 */
export async function recordContactStarted(
  workspaceId: string,
  actorId: string,
  event: {
    kind: ContactIntent
    subject: ContactTimelineSubject
    phone: string
    conversationId: string
  },
): Promise<void> {
  const call = event.kind === 'call'
  await CrmTimelineService.record({
    workspaceId,
    entity: timelineEntity(event.subject),
    category: 'CONVERSATION',
    action: call ? 'call.started' : 'whatsapp.started',
    summary: `${call ? 'iniciou uma ligação pela plataforma' : 'iniciou uma conversa no WhatsApp da plataforma'} (${event.phone})`,
    actorId,
    origin: 'USER',
    source: 'whatsapp',
    related: [{ type: 'CONVERSATION', id: event.conversationId }],
    refType: 'contact-started',
    refId: `${event.kind}:${event.conversationId}:${Date.now()}`,
  })
}

/** What the user pressed: a chat button or a call button. */
export type ContactIntent = 'whatsapp' | 'call'

export interface OpenedContactConversation {
  conversationId: string
  contactId: string
  connectionId: string
  /** Normalized number the conversation was opened for. */
  phone: string
  /** The contact opted out of broadcasts; the 1:1 conversation still opens. */
  optedOut: boolean
}

/**
 * With no better hint, a new conversation goes out through a connected
 * Z-API line (free text) before a Meta one (template outside the 24h window).
 */
export function pickLeadConnection(
  connections: WhatsAppConnection[],
): WhatsAppConnection | null {
  const connected = connections.filter((c) => c.status === 'CONNECTED')
  return (
    connected.find((c) => c.provider === 'ZAPI') ??
    connected[0] ??
    connections[0] ??
    null
  )
}

async function resolveConnection(
  workspaceId: string,
  connectionId: string | undefined,
): Promise<Result<WhatsAppConnection>> {
  const connections =
    await WhatsAppConnectionRepository.listByWorkspace(workspaceId)
  if (!connections.ok) return connections
  const connection = connectionId
    ? connections.value.find((c) => c.id === connectionId)
    : pickLeadConnection(connections.value)
  return connection ? ok(connection) : err(whatsappConnectionNotFound())
}

/** The contact of a number: the existing one (with or without the ninth digit) or a new one. */
async function ensureContactByPhone(
  workspaceId: string,
  name: string | undefined,
  phone: string,
): Promise<Result<WhatsAppContact | null>> {
  const waId = toStoredPhone(phone)
  if (!waId || !isLeadWhatsAppPhone(waId)) return ok(null)

  const found = await WhatsAppContactRepository.findManyByWaIds(
    workspaceId,
    whatsappCandidates(waId),
  )
  if (!found.ok) return found
  const existing =
    found.value.find((contact) => contact.waId === waId) ?? found.value[0]
  if (existing) return ok(existing)

  const created = await WhatsAppContactRepository.create({
    workspaceId,
    waId,
    name: name || undefined,
  })
  if (!created.ok && created.error.code === 'CONFLICT') {
    const again = await WhatsAppContactRepository.findByWaId(workspaceId, waId)
    return again.ok ? ok(again.value) : again
  }
  return created
}

export const ContactConversationService = {
  /**
   * Opens (or reuses) the conversation of a WhatsApp contact on the chosen
   * number, the one door every "WhatsApp" and "Ligar" button of the platform
   * goes through. A chat is refused when the contact is blocked on that
   * number; a call only needs the conversation to link its history.
   */
  async open(
    actorId: string,
    workspaceId: string,
    input: {
      contact: WhatsAppContact
      connectionId?: string
      intent?: ContactIntent
    },
  ): Promise<Result<OpenedContactConversation>> {
    const connection = await resolveConnection(workspaceId, input.connectionId)
    if (!connection.ok) return connection

    let optedOut = input.contact.broadcastOptedOutAt !== null
    if (input.intent !== 'call') {
      const lineBlocked = await WhatsAppContactBlockService.assertCanSend(
        connection.value,
        input.contact.waId,
      )
      if (!lineBlocked.ok) return lineBlocked
      const gate = await CrmCommunicationBlockService.assertNotBlocked(
        workspaceId,
        { phone: input.contact.waId, channel: 'WHATSAPP' },
      )
      if (!gate.ok) return gate
      optedOut = input.contact.broadcastOptedOutAt !== null
    }

    const conversation = await WhatsAppConversationService.start(
      actorId,
      workspaceId,
      { contactId: input.contact.id, connectionId: connection.value.id },
    )
    if (!conversation.ok) return conversation

    return ok({
      conversationId: conversation.value.id,
      contactId: input.contact.id,
      connectionId: connection.value.id,
      phone: input.contact.waId,
      optedOut,
    })
  },

  /**
   * Same door for a bare number (ServiceDesk directory, anything without a
   * CRM record): the contact is found or created from the phone.
   */
  async openByPhone(
    actorId: string,
    workspaceId: string,
    input: {
      phone: string
      name?: string
      connectionId?: string
      intent?: ContactIntent
    },
  ): Promise<Result<OpenedContactConversation>> {
    const membership = await assertModuleMember(
      actorId,
      workspaceId,
      'COMMUNICATION',
      { resource: 'conversations', action: 'CREATE' },
    )
    if (!membership.ok) return membership

    const contact = await ensureContactByPhone(
      workspaceId,
      input.name,
      input.phone,
    )
    if (!contact.ok) return contact
    if (!contact.value) {
      return err(validationError('Telefone inválido para o WhatsApp'))
    }

    const opened = await ContactConversationService.open(actorId, workspaceId, {
      contact: contact.value,
      connectionId: input.connectionId,
      intent: input.intent,
    })
    if (!opened.ok) return opened

    auditMutation({
      entity: 'whatsapp_conversation',
      action: 'update',
      actorId,
      targetId: opened.value.conversationId,
      meta: { source: 'open_by_phone', intent: input.intent ?? 'whatsapp' },
    })
    return opened
  },
}
