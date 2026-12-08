export const TRUSTED_NEWSLETTER_DOMAINS = ['stratustelecom.com.br'] as const

/** Exact domain match: subdomains and look-alike domains are not trusted. */
export function isTrustedNewsletterEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split('@').pop()
  return TRUSTED_NEWSLETTER_DOMAINS.some((trusted) => domain === trusted)
}

/** Every address outside the trusted domains must confirm its subscription. */
export function requiresNewsletterConfirmation(email: string): boolean {
  return !isTrustedNewsletterEmail(email)
}
