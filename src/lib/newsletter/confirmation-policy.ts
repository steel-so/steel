export const TRUSTED_NEWSLETTER_DOMAINS = ['stratustelecom.com.br'] as const

/** Exact domain match: subdomains and look-alike domains are not trusted. */
export function isTrustedNewsletterEmail(email: string): boolean {
  const parts = email.trim().toLowerCase().split('@')
  if (parts.length !== 2 || !parts[0]) return false
  return TRUSTED_NEWSLETTER_DOMAINS.some((trusted) => parts[1] === trusted)
}

/** Every address outside the trusted domains must confirm its subscription. */
export function requiresNewsletterConfirmation(email: string): boolean {
  return !isTrustedNewsletterEmail(email)
}
