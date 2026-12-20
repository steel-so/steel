/**
 * Pure helpers of the global Apollo segment catalog (no I/O). The catalog
 * tables have no `workspaceId` on purpose: taxonomy is platform data.
 */

/** Lowercase, accent-free, single-spaced: the dedupe key of a term. */
export function normalizeCatalogTerm(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Terms with their normalized key, deduplicated, empty ones dropped. */
export function uniqueCatalogTerms(
  terms: string[],
): Array<{ term: string; normalizedTerm: string }> {
  const seen = new Map<string, string>()
  for (const raw of terms) {
    const term = raw.trim().replace(/\s+/g, ' ')
    const normalizedTerm = normalizeCatalogTerm(term)
    if (!normalizedTerm || seen.has(normalizedTerm)) continue
    seen.set(normalizedTerm, term)
  }
  return [...seen].map(([normalizedTerm, term]) => ({ term, normalizedTerm }))
}

/** Edit distance (insert, delete, replace), two-row dynamic programming. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost,
      )
    }
    previous = current
  }
  return previous[b.length]
}

/** Typos tolerated by length: none for short words, 1 up to 7, then 2. */
function allowedTypos(length: number): number {
  if (length < 4) return 0
  return length <= 7 ? 1 : 2
}

/**
 * How well a query matches one name or synonym (both normalized): 3 exact,
 * 2 prefix/word-level, 1 approximate (typos), 0 no match.
 */
export function matchScore(query: string, candidate: string): number {
  if (!query || !candidate) return 0
  if (query === candidate) return 3
  if (query.length >= 3 && candidate.startsWith(query)) return 2
  const words = candidate.split(' ')
  if (words.includes(query)) return 2
  const pool = [candidate, ...words]
  const limit = allowedTypos(query.length)
  if (limit > 0 && pool.some((word) => editDistance(query, word) <= limit)) {
    return 1
  }
  return 0
}

export interface CatalogSegmentLike {
  name: string
  slug: string
  synonyms: string[]
}

/**
 * Words people use for a segment that the stored synonyms may not carry (the
 * catalog rows are seeded once). They count in matching, by segment slug.
 */
export const APOLLO_BUILTIN_SYNONYMS: Readonly<Record<string, string[]>> = {
  saude: [
    'dentista',
    'dentistas',
    'odontologia',
    'odontologico',
    'clinica odontologica',
    'consultorio',
    'fisioterapeuta',
    'fisioterapia',
    'psicologo',
    'psicologia',
    'nutricionista',
    'enfermagem',
    'laboratorio',
    'farmacia',
    'medicos',
    'clinicas',
    'hospitais',
  ],
}

/** Best score of the query against the segment's name, slug and synonyms. */
export function scoreSegment(
  query: string,
  segment: CatalogSegmentLike,
): number {
  const normalized = normalizeCatalogTerm(query)
  const names = [
    segment.name,
    segment.slug,
    ...segment.synonyms,
    ...(APOLLO_BUILTIN_SYNONYMS[segment.slug] ?? []),
  ]
  return Math.max(
    0,
    ...names.map((name) => matchScore(normalized, normalizeCatalogTerm(name))),
  )
}

/**
 * Generic terms that match almost every company (the member's list for the
 * health segment). They stay in the catalog, but are never suggested as
 * default chips. The final rule (a count threshold) is a product decision.
 */
export const APOLLO_LOW_SPECIFICITY_TERMS: ReadonlySet<string> = new Set([
  'b2c',
  'services',
  'alliance',
  'accessibility',
  'safety standards',
  'accreditation',
  'medical',
  'health care',
  'healthcare',
  'advanced infrastructure',
])

/** Chips pre-filled when a segment is picked (the user edits from there). */
export const APOLLO_SUGGESTED_KEYWORDS = 10
/** `ApolloSearchFiltersSchema.keywords` ceiling, in characters. */
export const APOLLO_KEYWORDS_MAX_CHARS = 600

/** The specific keywords to pre-fill: no generic terms, bounded count/size. */
export function suggestKeywords(
  keywords: string[],
  max: number = APOLLO_SUGGESTED_KEYWORDS,
): string[] {
  const out: string[] = []
  let size = 0
  for (const keyword of keywords) {
    if (out.length >= max) break
    if (APOLLO_LOW_SPECIFICITY_TERMS.has(normalizeCatalogTerm(keyword))) {
      continue
    }
    const next = size + keyword.length + 2
    if (next > APOLLO_KEYWORDS_MAX_CHARS) break
    out.push(keyword)
    size = next
  }
  return out
}
