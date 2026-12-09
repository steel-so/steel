import 'server-only'
import { auditMutation } from '@/lib/axiom/audit'
import { validationError } from '@/src/errors'
import { toStoredPhone } from '@/src/lib/phone-br'
import {
  BLOCKED_ATTEMPT_NOTE,
  CONTACT_ATTEMPT_DEDUPE_MS,
  OPEN_CONVERSATION_NOTE,
} from '@/src/lib/whatsapp/lead-contact'
import { err, ok, type Result } from '@/src/lib/result'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { assertModuleEnabled, assertModuleMember } from './authz'
import {
  ContactConversationService,
  type ContactIntent,
  type OpenedContactConversation,
  recordContactStarted,
} from './contact-conversation.service'
import { ensureLeadContact } from './crm-lead-contact-sync'

export { pickLeadConnection } from './contact-conversation.service'

const BLOCKED_CODES = new Set([
  'WHATSAPP_CONTACT_BLOCKED',
  'CRM_COMMUNICATION_BLOCKED',
])

export const CrmLeadWhatsappService = {
  /**
   * Opens the WhatsApp conversation of a lead phone: the open one when there
   * is one, else a new one. The contact is created as "Lead do CRM" when the
   * number is not a contact yet. Backs the "WhatsApp" and "Ligar" buttons of
   * the lead; the attempt lands on the lead's activities either way.
   */
  async open(
    actorId: string,
    workspaceId: string,
    leadId: string,
    input: {
      phone?: string
      connectionId?: string
      intent?: ContactIntent
    } = {},
  ): Promise<Result<OpenedContactConversation>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const enabled = await assertModuleEnabled(workspaceId, 'COMMUNICATION')
    if (!enabled.ok) return enabled

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead

    const wanted = input.phone ? toStoredPhone(input.phone) : null
    const phone =
      lead.value.phones.find((p) => toStoredPhone(p) === wanted) ??
      (input.phone ? undefined : lead.value.phones[0])
    if (!phone) {
      return err(validationError('Este lead não tem esse telefone'))
    }

    const contact = await ensureLeadContact(workspaceId, lead.value.name, phone)
    if (!contact.ok) return contact
    if (!contact.value) {
      return err(validationError('Telefone inválido para o WhatsApp'))
    }

    const opened = await ContactConversationService.open(actorId, workspaceId, {
      contact: contact.value,
      connectionId: input.connectionId,
      intent: input.intent,
    })
    const contactedWith = phone.startsWith('+') ? phone : `+${phone}`
    const channel = input.intent === 'call' ? 'PHONE' : 'WHATSAPP'
    if (!opened.ok) {
      if (BLOCKED_CODES.has(opened.error.code)) {
        await CrmLeadRepository.createContactAttempt({
          leadId,
          workspaceId,
          createdById: actorId,
          contactedWith,
          channel,
          outcome: 'ATTEMPTED',
          occurredAt: new Date(),
          note: `${BLOCKED_ATTEMPT_NOTE}: ${opened.error.message}`,
        })
      }
      return opened
    }

    auditMutation({
      entity: 'crm_lead',
      action: 'update',
      actorId,
      targetId: leadId,
      meta: { whatsappConversationId: opened.value.conversationId },
    })
    const now = new Date()
    const recent = await CrmLeadRepository.findRecentConversationAttempt(
      leadId,
      opened.value.conversationId,
      new Date(now.getTime() - CONTACT_ATTEMPT_DEDUPE_MS),
    )
    if (recent.ok && recent.value) return ok({ ...opened.value, phone })

    await CrmLeadRepository.createContactAttempt({
      leadId,
      workspaceId,
      createdById: actorId,
      contactedWith,
      channel,
      outcome: 'ATTEMPTED',
      occurredAt: now,
      note: `${OPEN_CONVERSATION_NOTE} ${opened.value.conversationId}`,
    })
    await recordContactStarted(workspaceId, actorId, {
      kind: input.intent === 'call' ? 'call' : 'whatsapp',
      subject: { leadId },
      phone,
      conversationId: opened.value.conversationId,
    })
    return ok({ ...opened.value, phone })
  },
}
