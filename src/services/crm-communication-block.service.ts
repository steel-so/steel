import 'server-only'
import type { WhatsAppContact } from '@prisma/client'
import { whatsappContactBlocked } from '@/src/errors'
import { err, ok, type Result } from '@/src/lib/result'
import { whatsappCandidates } from '@/src/lib/servicedesk/document'
import { WhatsAppContactBlockRepository } from '@/src/repositories/whatsapp-contact-block.repository'

export interface CommunicationCheck {
  /** The contact asked not to receive broadcasts (LGPD); a 1:1 chat stays allowed. */
  optedOut: boolean
}

/**
 * The gate every "WhatsApp" button of the CRM goes through before a
 * conversation is opened. A contact blocked on the chosen number never gets a
 * conversation from the CRM; a broadcast opt-out is only reported, because it
 * covers mass messages and not a person talking to the contact one to one.
 */
export const CrmCommunicationBlockService = {
  async assertCanMessage(
    connectionId: string,
    contact: Pick<WhatsAppContact, 'waId' | 'broadcastOptedOutAt'>,
  ): Promise<Result<CommunicationCheck>> {
    const block = await WhatsAppContactBlockRepository.findActive(
      connectionId,
      whatsappCandidates(contact.waId),
    )
    if (!block.ok) return block
    if (block.value) return err(whatsappContactBlocked())
    return ok({ optedOut: contact.broadcastOptedOutAt !== null })
  },
}
