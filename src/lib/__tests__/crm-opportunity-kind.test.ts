import { describe, expect, it } from 'vitest'
import { resolveBestPrice } from '../crm-customer-pricing'
import {
  CRM_OPPORTUNITY_KIND_LABELS,
  CRM_OPPORTUNITY_KINDS,
  customerOpportunityName,
  isExpansionKind,
  skipsLeadProductGuard,
} from '../crm-opportunity-kind'
import type { PriceListEntry } from '../crm-price-resolution'

describe('opportunity kinds', () => {
  it('has a label for every kind', () => {
    for (const kind of CRM_OPPORTUNITY_KINDS) {
      expect(CRM_OPPORTUNITY_KIND_LABELS[kind]).toBeTruthy()
    }
  })

  it('treats upsell and cross-sell as expansion', () => {
    expect(isExpansionKind('UPSELL')).toBe(true)
    expect(isExpansionKind('CROSS_SELL')).toBe(true)
    expect(isExpansionKind('RENEWAL')).toBe(false)
    expect(isExpansionKind('NEW_BUSINESS')).toBe(false)
    expect(isExpansionKind(undefined)).toBe(false)
  })

  it('lets only first sales through the lead and product guard', () => {
    expect(skipsLeadProductGuard(undefined)).toBe(false)
    expect(skipsLeadProductGuard(null)).toBe(false)
    expect(skipsLeadProductGuard('NEW_BUSINESS')).toBe(false)
    expect(skipsLeadProductGuard('UPSELL')).toBe(true)
    expect(skipsLeadProductGuard('CROSS_SELL')).toBe(true)
    expect(skipsLeadProductGuard('RENEWAL')).toBe(true)
  })

  it('proposes a name with the kind, the product and the customer', () => {
    expect(customerOpportunityName('UPSELL', 'Acme', 'Plano Pro')).toBe(
      'Upsell · Plano Pro · Acme',
    )
    expect(customerOpportunityName('RENEWAL', 'Acme')).toBe('Renovação · Acme')
  })
})

describe('resolveBestPrice', () => {
  const product = { id: 'p1', unitPrice: 100, currency: 'BRL' }
  const at = new Date('2026-12-21T12:00:00.000Z')
  const entry = (overrides: Partial<PriceListEntry> = {}): PriceListEntry => ({
    priceListId: 'l1',
    productId: 'p1',
    price: 80,
    currency: 'BRL',
    validFrom: null,
    validUntil: null,
    listValidFrom: null,
    listValidUntil: null,
    listActive: true,
    ...overrides,
  })

  it('uses the first valid price-list entry', () => {
    expect(resolveBestPrice(product, [entry()], at)).toMatchObject({
      unitPrice: 80,
      source: 'PRICE_LIST',
      priceListId: 'l1',
    })
  })

  it('skips an inactive list and takes the next valid one', () => {
    const result = resolveBestPrice(
      product,
      [
        entry({ listActive: false, priceListId: 'old', price: 10 }),
        entry({ priceListId: 'l2', price: 70 }),
      ],
      at,
    )
    expect(result).toMatchObject({ unitPrice: 70, priceListId: 'l2' })
  })

  it('falls back to the catalog price', () => {
    expect(resolveBestPrice(product, [], at)).toMatchObject({
      unitPrice: 100,
      source: 'CATALOG',
    })
    expect(
      resolveBestPrice(
        product,
        [entry({ validUntil: new Date('2026-01-01') })],
        at,
      ).source,
    ).toBe('CATALOG')
  })
})
