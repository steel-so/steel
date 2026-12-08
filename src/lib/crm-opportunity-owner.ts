import type { CrmOwnerStrategy } from '@/src/schemas/crm-settings.schema'

export const OPPORTUNITY_ROTATION_SCOPE = 'OPPORTUNITY'

export interface ResolvedOwner {
  ownerId: string
  strategy: CrmOwnerStrategy
}

/** Drops duplicates and anything that is not a known strategy, keeping order. */
export function normalizeStrategyOrder(
  order: readonly string[],
): CrmOwnerStrategy[] {
  const known: readonly string[] = ['PORTFOLIO', 'PRODUCT', 'ROUND_ROBIN']
  const seen = new Set<string>()
  const result: CrmOwnerStrategy[] = []
  for (const strategy of order) {
    if (!known.includes(strategy) || seen.has(strategy)) continue
    seen.add(strategy)
    result.push(strategy as CrmOwnerStrategy)
  }
  return result
}

export type OwnerResolvers = Partial<
  Record<CrmOwnerStrategy, () => Promise<string | null> | string | null>
>

/**
 * Walks the rules in order and returns the first that yields an owner. A rule
 * without a resolver, or whose resolver returns nothing, is skipped, and later
 * rules are not evaluated once one wins (so a rotation is never advanced for
 * an opportunity that a previous rule already placed).
 */
export async function resolveOwnerByOrder(
  order: readonly string[],
  resolvers: OwnerResolvers,
): Promise<ResolvedOwner | null> {
  for (const strategy of normalizeStrategyOrder(order)) {
    const ownerId = await resolvers[strategy]?.()
    if (ownerId) return { ownerId, strategy }
  }
  return null
}

/** PORTFOLIO: the company's account owner wins over the contact's company's. */
export function pickPortfolioOwner(input: {
  companyAccountOwnerId?: string | null
  contactCompanyAccountOwnerId?: string | null
}): string | null {
  return (
    input.companyAccountOwnerId ?? input.contactCompanyAccountOwnerId ?? null
  )
}

/** PRODUCT: the owner of the first product (in the given order) that has one. */
export function pickProductOwner(
  productIds: readonly string[],
  ownerByProductId: ReadonlyMap<string, string | null>,
): string | null {
  for (const productId of productIds) {
    const ownerId = ownerByProductId.get(productId)
    if (ownerId) return ownerId
  }
  return null
}

export interface RotationRow {
  userId: string
  lastAssignedAt: Date | null
  assignedCount: number
}

/**
 * ROUND_ROBIN: among the eligible users, the one assigned the longest ago.
 * Never-assigned users go first, then ties break by fewer assignments and
 * finally by user id so the outcome is deterministic.
 */
export function pickRoundRobinUser(
  eligibleUserIds: readonly string[],
  rows: readonly RotationRow[],
): string | null {
  const byUser = new Map(rows.map((row) => [row.userId, row]))
  const ranked = [...new Set(eligibleUserIds)].map((userId) => ({
    userId,
    at: byUser.get(userId)?.lastAssignedAt?.getTime() ?? -1,
    count: byUser.get(userId)?.assignedCount ?? 0,
  }))
  ranked.sort(
    (a, b) =>
      a.at - b.at || a.count - b.count || a.userId.localeCompare(b.userId),
  )
  return ranked[0]?.userId ?? null
}

export const OWNER_STRATEGY_LABELS: Record<CrmOwnerStrategy, string> = {
  PORTFOLIO: 'carteira',
  PRODUCT: 'produto',
  ROUND_ROBIN: 'rodízio',
}
