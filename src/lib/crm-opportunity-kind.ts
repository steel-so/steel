/**
 * Why an opportunity exists. Client-safe (no Prisma import): the schema, the
 * services and the customer screens share one list and its pt-BR labels.
 */
export const CRM_OPPORTUNITY_KINDS = [
  'NEW_BUSINESS',
  'UPSELL',
  'CROSS_SELL',
  'RENEWAL',
] as const

export type CrmOpportunityKindValue = (typeof CRM_OPPORTUNITY_KINDS)[number]

export const CRM_OPPORTUNITY_KIND_LABELS: Record<
  CrmOpportunityKindValue,
  string
> = {
  NEW_BUSINESS: 'Novo negócio',
  UPSELL: 'Upsell',
  CROSS_SELL: 'Cross-sell',
  RENEWAL: 'Renovação',
}

/** Kinds that sell something more to a customer who already buys. */
export function isExpansionKind(
  kind: CrmOpportunityKindValue | null | undefined,
): boolean {
  return kind === 'UPSELL' || kind === 'CROSS_SELL'
}

/**
 * The one-open-deal-per-lead-and-product guard protects first sales only: a
 * deal of another kind (upsell, cross-sell, renewal) for the same product is
 * a different negotiation and must not be blocked by it.
 */
export function skipsLeadProductGuard(
  kind: CrmOpportunityKindValue | null | undefined,
): boolean {
  return kind !== undefined && kind !== null && kind !== 'NEW_BUSINESS'
}

/** Name proposed for a deal opened from the customer page. */
export function customerOpportunityName(
  kind: CrmOpportunityKindValue,
  customerName: string,
  productName?: string | null,
): string {
  const label = CRM_OPPORTUNITY_KIND_LABELS[kind]
  return productName
    ? `${label} · ${productName} · ${customerName}`
    : `${label} · ${customerName}`
}
