import {
  type PriceListEntry,
  type ResolvedPrice,
  resolveUnitPrice,
} from '@/src/lib/crm-price-resolution'

/**
 * Price of a product for a deal opened without a chosen price list: the
 * first valid price-list entry (entries come oldest list first), else the
 * catalog price.
 */
export function resolveBestPrice(
  product: { id: string; unitPrice: number; currency: string },
  entries: PriceListEntry[],
  at: Date,
): ResolvedPrice {
  for (const entry of entries) {
    if (entry.productId !== product.id) continue
    const resolved = resolveUnitPrice(product, entry, at)
    if (resolved.source === 'PRICE_LIST') return resolved
  }
  return resolveUnitPrice(product, undefined, at)
}
