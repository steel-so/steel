/**
 * Tells a person's e-mail answer from the machine ones: delivery failures
 * (bounces), auto-replies and out-of-office notes. The e-mail log carries no
 * headers, so this reads the sender and the subject, conservatively: only
 * well-known markers count, a real answer is never dropped for a doubtful one.
 */

const AUTOMATED_SENDER =
  /^(mailer-daemon|postmaster|no-?reply|do-?not-?reply|noreply|bounce[sd]?|bounces?\+.*|mail-delivery-subsystem)@/i

const AUTOMATED_SUBJECT = [
  /^\s*(auto(matic)?[\s-]*(reply|response)|autoresponder)\b/i,
  /^\s*(out of (the )?office|ooo)\b/i,
  /\b(undeliver(able|ed)|delivery (status notification|failure)|mail delivery failed|returned mail|failure notice)\b/i,
  /^\s*(resposta autom[aá]tica|mensagem autom[aá]tica|fora do escrit[oó]rio|aus[eê]ncia)/i,
  /\b(n[aã]o entregue|falha (na|de) entrega|mensagem n[aã]o p[oô]de ser entregue)\b/i,
]

export function isAutomatedEmailReply(input: {
  fromEmail: string
  subject?: string | null
}): boolean {
  if (AUTOMATED_SENDER.test(input.fromEmail.trim())) return true
  const subject = input.subject ?? ''
  return AUTOMATED_SUBJECT.some((pattern) => pattern.test(subject))
}
