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
