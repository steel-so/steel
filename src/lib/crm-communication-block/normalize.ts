export type BlockKind = 'EMAIL' | 'PHONE' | 'DOMAIN'
export type BlockChannel = 'EMAIL' | 'WHATSAPP'
export type BlockScope = 'ALL' | BlockChannel

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DOMAIN_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/

export const BLOCKED_MESSAGE = 'Contato na lista de bloqueio'

export function normalizeEmail(raw: string | null | undefined): string | null {
  const value = raw?.trim().toLowerCase()
  return value && EMAIL_PATTERN.test(value) ? value : null
}

export function emailDomain(email: string): string {
  return email.slice(email.lastIndexOf('@') + 1)
}

/** `@Acme.com`, `https://www.acme.com/x` or `ACME.com` -> `acme.com`. */
export function normalizeDomain(raw: string | null | undefined): string | null {
  let value = raw?.trim().toLowerCase() ?? ''
  if (value.includes('@')) value = value.slice(value.lastIndexOf('@') + 1)
  value = value.replace(/^[a-z]+:\/\//, '').split(/[/?#:]/)[0]
  value = value.replace(/^www\./, '')
  return DOMAIN_PATTERN.test(value) ? value : null
}

/**
 * Canonical phone: digits with the country code (E.164 without the "+").
 * Brazilian numbers typed without it (10-11 digits) get `55`, like the lead
 * dedupe and the campaign `waId`.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null
  let digits = raw.replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`
  if (digits.length < 12 || digits.length > 15) return null
  return digits
}

/**
 * Every spelling a block on a phone must match: with and without the `55`,
 * and with or without the Brazilian mobile ninth digit (WhatsApp ids of old
 * contacts omit it). The first item is the canonical one.
 */
export function phoneVariants(raw: string | null | undefined): string[] {
  const canonical = normalizePhone(raw)
  if (!canonical) return []
  const variants = new Set<string>([canonical])
  if (canonical.startsWith('55')) {
    const national = canonical.slice(2)
    variants.add(national)
    if (national.length === 11 && national[2] === '9') {
      const old = national.slice(0, 2) + national.slice(3)
      variants.add(old)
      variants.add(`55${old}`)
    } else if (national.length === 10 && /^[6-9]/.test(national.slice(2))) {
      const modern = `${national.slice(0, 2)}9${national.slice(2)}`
      variants.add(modern)
      variants.add(`55${modern}`)
    }
  }
  return [...variants]
}

export function normalizeBlockValue(
  kind: BlockKind,
  raw: string | null | undefined,
): string | null {
  if (kind === 'EMAIL') return normalizeEmail(raw)
  if (kind === 'DOMAIN') return normalizeDomain(raw)
  return normalizePhone(raw)
}

/** Guesses the kind of a free-form value (CSV import without a type column). */
export function inferBlockKind(raw: string): BlockKind | null {
  const value = raw.trim()
  if (!value) return null
  if (normalizeEmail(value)) return 'EMAIL'
  if (value.startsWith('@')) return normalizeDomain(value) ? 'DOMAIN' : null
  if (/^\+?[\d\s().-]{8,}$/.test(value)) {
    return normalizePhone(value) ? 'PHONE' : null
  }
  return normalizeDomain(value) ? 'DOMAIN' : null
}

/** Does a block of `scope` apply to a send through `channel`? */
export function scopeCoversChannel(
  scope: BlockScope,
  channel: BlockChannel,
): boolean {
  return scope === 'ALL' || scope === channel
}
