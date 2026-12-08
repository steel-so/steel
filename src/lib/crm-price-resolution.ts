export interface PriceListEntry {
  priceListId: string
  productId: string
  price: number
  currency: string
  validFrom: Date | null
  validUntil: Date | null
  listValidFrom: Date | null
  listValidUntil: Date | null
  listActive: boolean
}

export interface ResolvedPrice {
  productId: string
  unitPrice: number
  source: 'PRICE_LIST' | 'CATALOG'
  priceListId: string | null
  currency: string
}

function isWithin(at: Date, from: Date | null, until: Date | null): boolean {
  if (from && at < from) return false
  if (until && at > until) return false
  return true
}

/**
 * Price of a catalog item at `at`: the price-list entry when the list is
 * active and both the list and the entry are valid, else the catalog price.
 */
export function resolveUnitPrice(
  product: { id: string; unitPrice: number; currency: string },
  entry: PriceListEntry | undefined,
  at: Date,
): ResolvedPrice {
  if (
    entry &&
    entry.productId === product.id &&
    entry.listActive &&
    isWithin(at, entry.listValidFrom, entry.listValidUntil) &&
    isWithin(at, entry.validFrom, entry.validUntil)
  ) {
    return {
      productId: product.id,
      unitPrice: entry.price,
      source: 'PRICE_LIST',
      priceListId: entry.priceListId,
      currency: entry.currency,
    }
  }
  return {
    productId: product.id,
    unitPrice: product.unitPrice,
    source: 'CATALOG',
    priceListId: null,
    currency: product.currency,
  }
}
