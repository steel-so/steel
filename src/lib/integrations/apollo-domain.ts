/**
 * Company-domain input for the Apollo search. Apollo silently ignores a value
 * that is not a domain, which turns the search into "the whole base" and makes
 * "select all" expensive. So only a real hostname becomes a filter.
 */

export const APOLLO_DOMAIN_ERROR =
  'Domínio inválido: use algo como empresa.com.br'

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const TLD = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/

/**
 * Returns the bare lowercase domain ("empresa.com.br") or null when the text
 * is not a domain. Accepts a pasted URL and drops scheme, "www.", path, query
 * and fragment.
 */
export function normalizeApolloDomain(raw: string): string | null {
  let text = raw.trim().toLowerCase()
  if (!text || /\s/.test(text)) return null
  text = text.replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
  text = text.split(/[/?#]/, 1)[0] ?? ''
  if (text.includes('@') || text.includes(':')) return null
  text = text.replace(/^www\./, '').replace(/\.$/, '')
  if (text.length === 0 || text.length > 253) return null
  const labels = text.split('.')
  if (labels.length < 2) return null
  if (!labels.every((label) => LABEL.test(label))) return null
  if (!TLD.test(labels[labels.length - 1] ?? '')) return null
  return text
}
