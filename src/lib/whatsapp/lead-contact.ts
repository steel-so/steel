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

/** Neutral label of a contact attempt, shared by the timeline and the lead screens. */
export function contactAttemptOutcomeLabel(a: {
  outcome: string
  note: string | null
}): string {
  if (a.outcome === 'REACHED') return 'conseguiu falar'
  if (a.note?.startsWith(OPEN_CONVERSATION_NOTE)) return 'conversa aberta'
  if (a.note?.startsWith(BLOCKED_ATTEMPT_NOTE)) return 'bloqueada'
  return 'sem retorno'
}

/** Same label for a detail line: capitalized, and a miss reads as a failed attempt. */
export function contactAttemptDetail(a: {
  outcome: string
  note: string | null
}): string {
  const label = contactAttemptOutcomeLabel(a)
  if (label === 'sem retorno') return 'Tentativa sem retorno'
  if (label === 'bloqueada') {
    const reason = a.note
      ?.slice(BLOCKED_ATTEMPT_NOTE.length)
      .replace(/^:\s*/, '')
    if (reason?.trim()) return `Bloqueada: ${reason.trim()}`
  }
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/** The same open conversation is not logged again inside this window. */
export const CONTACT_ATTEMPT_DEDUPE_MS = 30 * 60 * 1000
