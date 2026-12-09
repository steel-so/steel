/** Description given to a WhatsApp contact that comes from a CRM lead. */
export const LEAD_CONTACT_DESCRIPTION = 'Lead do CRM'

/** Phones worth a WhatsApp contact: DDD + number, with or without 55. */
export function isLeadWhatsAppPhone(digits: string): boolean {
  return digits.length >= 10 && digits.length <= 15
}

/** Note prefix of the contact attempt recorded when a lead chat is opened. */
export const OPEN_CONVERSATION_NOTE = 'Conversa aberta'

/** Note prefix of the contact attempt a blocked chat leaves on the lead. */
export const BLOCKED_ATTEMPT_NOTE = 'Bloqueada'

/** The same open conversation is not logged again inside this window. */
export const CONTACT_ATTEMPT_DEDUPE_MS = 30 * 60 * 1000
