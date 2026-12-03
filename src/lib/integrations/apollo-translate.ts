/**
 * The Apollo import UI is in pt-BR but Apollo only understands English
 * ("Brazil", "healthcare"). Filters are stored and sent in English; these pure
 * helpers translate for display and for what the user types.
 */

type Pair = readonly [pt: string, en: string]

const COUNTRIES: readonly Pair[] = [
  ['Brasil', 'Brazil'],
  ['Estados Unidos', 'United States'],
  ['Reino Unido', 'United Kingdom'],
  ['Espanha', 'Spain'],
  ['França', 'France'],
  ['Alemanha', 'Germany'],
  ['Itália', 'Italy'],
  ['Canadá', 'Canada'],
  ['México', 'Mexico'],
  ['Colômbia', 'Colombia'],
  ['Japão', 'Japan'],
  ['Holanda', 'Netherlands'],
  ['Suíça', 'Switzerland'],
  ['Índia', 'India'],
  ['Portugal', 'Portugal'],
  ['Argentina', 'Argentina'],
  ['Chile', 'Chile'],
  ['Uruguai', 'Uruguay'],
  ['Paraguai', 'Paraguay'],
  ['Peru', 'Peru'],
]

export const APOLLO_KEYWORDS: readonly Pair[] = [
  ['telecom', 'telecom'],
  ['telecomunicações', 'telecommunications'],
  ['ISP', 'ISP'],
  ['SaaS', 'SaaS'],
  ['fibra óptica', 'fiber optic'],
  ['provedor de internet', 'internet service provider'],
  ['nuvem', 'cloud'],
  ['software', 'software'],
  ['tecnologia', 'technology'],
  ['varejo', 'retail'],
  ['logística', 'logistics'],
  ['saúde', 'healthcare'],
  ['educação', 'education'],
  ['serviços financeiros', 'financial services'],
  ['indústria', 'manufacturing'],
  ['agronegócio', 'agribusiness'],
]

const norm = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

function table(pairs: readonly Pair[], from: 0 | 1): Map<string, string> {
  const to = from === 0 ? 1 : 0
  return new Map(pairs.map((pair) => [norm(pair[from]), pair[to]]))
}

const countryToEn = table(COUNTRIES, 0)
const countryToPt = table(COUNTRIES, 1)
const keywordToEn = table(APOLLO_KEYWORDS, 0)
const keywordToPt = table(APOLLO_KEYWORDS, 1)

function mapSegments(text: string, countries: Map<string, string>): string {
  return text
    .split(',')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) => countries.get(norm(segment)) ?? segment)
    .join(', ')
}

/** "Santos, Brasil" → "Santos, Brazil". */
export function locationToApollo(text: string): string {
  return mapSegments(text, countryToEn)
}

/** "Santos, Brazil" → "Santos, Brasil". */
export function locationFromApollo(text: string): string {
  return mapSegments(text, countryToPt)
}

/** "saúde" → "healthcare"; anything outside the catalog goes as typed. */
export function keywordToApollo(text: string): string {
  return keywordToEn.get(norm(text)) ?? text.trim()
}

/** "healthcare" → "saúde". */
export function keywordFromApollo(text: string): string {
  return keywordToPt.get(norm(text)) ?? text
}
