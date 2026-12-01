import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from '@/src/repositories/db-error'
import type { WhatsAppCrmCompanyDTO } from '@/types/whatsapp-conversation'
import { WhatsAppConversationService } from './whatsapp-conversation.service'

export const WhatsAppCrmCompanyService = {
  /**
   * Company of the conversation's contact, read from the CRM: the person
   * linked to the contact, else a person/lead with the same number. `null`
   * when the CRM knows no company for them.
   */
  async forConversation(
    actorId: string,
    workspaceId: string,
    conversationId: string,
  ): Promise<Result<WhatsAppCrmCompanyDTO | null>> {
    // Same visibility rules as the conversation itself (404 when hidden).
    const conversation = await WhatsAppConversationService.get(
      actorId,
      workspaceId,
      conversationId,
    )
    if (!conversation.ok) return conversation
    const waId = conversation.value.contactWaId
    const phones = [waId, `+${waId}`]
    const company = { select: { id: true, name: true } }

    try {
      const contact = await prisma.whatsAppContact.findFirst({
        where: { id: conversation.value.contactId, workspaceId },
        select: {
          crmPerson: { select: { deletedAt: true, company } },
        },
      })
      const linked = contact?.crmPerson
      if (linked && !linked.deletedAt && linked.company) {
        return ok(linked.company)
      }

      const person = await prisma.crmPerson.findFirst({
        where: {
          workspaceId,
          deletedAt: null,
          companyId: { not: null },
          phones: { hasSome: phones },
        },
        orderBy: { updatedAt: 'desc' },
        select: { company },
      })
      if (person?.company) return ok(person.company)

      const lead = await prisma.crmLead.findFirst({
        where: {
          workspaceId,
          deletedAt: null,
          phones: { hasSome: phones },
          OR: [{ companyId: { not: null } }, { company: { not: null } }],
        },
        orderBy: { updatedAt: 'desc' },
        select: { company: true, linkedCompany: company },
      })
      if (lead?.linkedCompany) return ok(lead.linkedCompany)
      const text = lead?.company?.trim()
      return ok(text ? { id: null, name: text } : null)
    } catch (error) {
      return err(dbError('Failed to read the CRM company of a contact', error))
    }
  },
}
