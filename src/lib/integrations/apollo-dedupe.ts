import { normalizeApolloDomain } from './apollo-domain'

/**
 * Pure helpers of the Apollo duplicate check: contact keys are normalized the
 * same way the lead dedupe does (lowercase e-mail, digits-only phone) and
 * compared against the keys the workspace already has. Only counts leave
 * this module (LGPD): never which lead matched.
 */

export const APOLLO_DEDUPE_MAX_KEYS = 200

export interface DedupeKeys {
  emails: string[]
  phones: string[]
  domains: string[]
}

export interface DedupeCount {
  total: number
  existing: number
  new: number
}

function unique(values: string[]): string[] {
  return [...new Set(values)]
}

export function normalizeDedupeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null
}

/** Digits only, 8 to 15 of them (E.164 range); anything else is not a phone. */
export function normalizeDedupePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  return digits.length >= 8 && digits.length <= 15 ? digits : null
}

/** Normalizes, drops invalid values and repeats, and reports what was dropped. */
export function normalizeDedupeKeys(input: {
  emails: string[]
  phones: string[]
  domains: string[]
}): { keys: DedupeKeys; invalid: number } {
  let invalid = 0
  const pick = (
    values: string[],
    normalize: (raw: string) => string | null,
  ): string[] => {
    const out: string[] = []
    for (const value of values) {
      const normalized = normalize(value)
      if (normalized) out.push(normalized)
      else invalid += 1
    }
    return unique(out)
  }
  return {
    keys: {
      emails: pick(input.emails, normalizeDedupeEmail),
      phones: pick(input.phones, normalizeDedupePhone),
      domains: pick(input.domains, normalizeApolloDomain),
    },
    invalid,
  }
}

/** How many of `keys` the workspace already has, and how many are new. */
export function countAgainst(keys: string[], existing: Set<string>) {
  const found = keys.filter((key) => existing.has(key)).length
  return { total: keys.length, existing: found, new: keys.length - found }
}

/**
 * Scales the share of new people seen in a sample to the whole search total
 * (an estimate: the sample is the first page, not a random draw).
 */
export function estimateNewTotal(
  totalEntries: number,
  checked: number,
  newInSample: number,
): number | null {
  if (checked <= 0) return null
  return Math.round(totalEntries * (newInSample / checked))
}
