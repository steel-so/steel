/**
 * Expansion suggestions for a customer: the manager's product relations first,
 * then "customers who bought X also bought Y" computed from the contracts.
 * Pure and client-safe.
 */

const DAY_MS = 86_400_000

export type ProductRelationValue = 'COMPLEMENT' | 'UPGRADE' | 'CROSS_SELL'
export type SuggestedKind = 'UPSELL' | 'CROSS_SELL'
export type RecommendationSource = 'RULE' | 'ALSO_BOUGHT'

export const PRODUCT_RELATION_LABELS: Record<ProductRelationValue, string> = {
  COMPLEMENT: 'Complemento',
  UPGRADE: 'Upgrade',
  CROSS_SELL: 'Venda cruzada',
}

/** An upgrade is an upsell; a complement or cross-sell is a cross-sell. */
export function suggestedKindFor(
  relation: ProductRelationValue,
): SuggestedKind {
  return relation === 'UPGRADE' ? 'UPSELL' : 'CROSS_SELL'
}

export interface RecommendationRule {
  productId: string
  relatedProductId: string
  relation: ProductRelationValue
  minContractAgeDays: number | null
  note: string | null
}

export interface CustomerHolding {
  productId: string
  startDate: Date
}

export interface CoOccurrence {
  productId: string
  relatedProductId: string
  customers: number
}

export interface CatalogEntry {
  id: string
  name: string
  active: boolean
}

export interface Recommendation {
  productId: string
  name: string
  relation: ProductRelationValue
  kind: SuggestedKind
  source: RecommendationSource
  basedOnProductId: string
  reason: string
  note: string | null
  score: number
}

export interface RecommendationInput {
  holdings: CustomerHolding[]
  rules: RecommendationRule[]
  coOccurrence: CoOccurrence[]
  /** Customers per product, the denominator of the fallback confidence. */
  buyerCounts: Map<string, number>
  /** Products the customer is already negotiating in an open deal. */
  negotiatingProductIds: Set<string>
  catalog: Map<string, CatalogEntry>
  now: Date
  /** Least customers holding both products for the fallback to count. */
  minSupport?: number
  /** Least share of the source's buyers who also bought the product. */
  minConfidence?: number
  limit?: number
}

const RELATION_WEIGHT: Record<ProductRelationValue, number> = {
  UPGRADE: 30,
  CROSS_SELL: 20,
  COMPLEMENT: 10,
}

/** Rules always outrank the computed fallback, whose score stays below this. */
const RULE_BASE_SCORE = 1000

/** Days since the customer first held the product, or `null` if it does not. */
function holdingAgeDays(
  holdings: CustomerHolding[],
  productId: string,
  now: Date,
): number | null {
  const starts = holdings
    .filter((holding) => holding.productId === productId)
    .map((holding) => holding.startDate.getTime())
  if (starts.length === 0) return null
  return Math.floor((now.getTime() - Math.min(...starts)) / DAY_MS)
}

export function rankRecommendations(
  input: RecommendationInput,
): Recommendation[] {
  const {
    holdings,
    rules,
    coOccurrence,
    buyerCounts,
    negotiatingProductIds,
    catalog,
    now,
  } = input
  const minSupport = input.minSupport ?? 2
  const minConfidence = input.minConfidence ?? 0.2
  const limit = input.limit ?? 10

  const held = new Set(holdings.map((holding) => holding.productId))
  const allowed = (productId: string): CatalogEntry | null => {
    if (held.has(productId) || negotiatingProductIds.has(productId)) return null
    const entry = catalog.get(productId)
    return entry?.active ? entry : null
  }

  const best = new Map<string, Recommendation>()
  const keep = (candidate: Recommendation) => {
    const current = best.get(candidate.productId)
    if (!current || candidate.score > current.score) {
      best.set(candidate.productId, candidate)
    }
  }

  for (const rule of rules) {
    const age = holdingAgeDays(holdings, rule.productId, now)
    if (age === null) continue
    if (rule.minContractAgeDays !== null && age < rule.minContractAgeDays) {
      continue
    }
    const target = allowed(rule.relatedProductId)
    if (!target) continue
    const source = catalog.get(rule.productId)
    keep({
      productId: target.id,
      name: target.name,
      relation: rule.relation,
      kind: suggestedKindFor(rule.relation),
      source: 'RULE',
      basedOnProductId: rule.productId,
      reason: source
        ? `${PRODUCT_RELATION_LABELS[rule.relation]} de ${source.name}`
        : PRODUCT_RELATION_LABELS[rule.relation],
      note: rule.note,
      score: RULE_BASE_SCORE + RELATION_WEIGHT[rule.relation],
    })
  }

  for (const pair of coOccurrence) {
    if (!held.has(pair.productId) || pair.customers < minSupport) continue
    const base = buyerCounts.get(pair.productId) ?? 0
    if (base === 0) continue
    const confidence = pair.customers / base
    if (confidence < minConfidence) continue
    const target = allowed(pair.relatedProductId)
    if (!target) continue
    const source = catalog.get(pair.productId)
    keep({
      productId: target.id,
      name: target.name,
      relation: 'CROSS_SELL',
      kind: 'CROSS_SELL',
      source: 'ALSO_BOUGHT',
      basedOnProductId: pair.productId,
      reason: `${Math.round(confidence * 100)}% dos clientes que contrataram ${source?.name ?? 'este produto'} também contrataram`,
      note: null,
      score: Math.round(confidence * 100 * 100) / 100,
    })
  }

  return [...best.values()]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'pt-BR'))
    .slice(0, limit)
}

/**
 * Directed "has both" counts and customers per product, from the (customer,
 * product) pairs of the live contracts. A customer counts once per product.
 */
export function computeCoOccurrence(
  pairs: { customerId: string; productId: string }[],
): { coOccurrence: CoOccurrence[]; buyerCounts: Map<string, number> } {
  const byCustomer = new Map<string, Set<string>>()
  for (const pair of pairs) {
    const set = byCustomer.get(pair.customerId) ?? new Set<string>()
    set.add(pair.productId)
    byCustomer.set(pair.customerId, set)
  }

  const buyerCounts = new Map<string, number>()
  const together = new Map<string, number>()
  for (const products of byCustomer.values()) {
    const list = [...products]
    for (const productId of list) {
      buyerCounts.set(productId, (buyerCounts.get(productId) ?? 0) + 1)
    }
    for (const a of list) {
      for (const b of list) {
        if (a === b) continue
        const key = `${a}\u0000${b}`
        together.set(key, (together.get(key) ?? 0) + 1)
      }
    }
  }

  const coOccurrence = [...together.entries()].map(([key, customers]) => {
    const [productId, relatedProductId] = key.split('\u0000')
    return { productId, relatedProductId, customers }
  })
  return { coOccurrence, buyerCounts }
}
