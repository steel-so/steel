import { describe, expect, it } from 'vitest'
import {
  computeLineItemTotal,
  summarizeLineItems,
} from '../crm-line-item-total'
import { type PriceListEntry, resolveUnitPrice } from '../crm-price-resolution'

const product = { id: 'p1', unitPrice: 100, currency: 'BRL' }
const at = new Date('2026-06-15T12:00:00Z')

function entry(overrides: Partial<PriceListEntry> = {}): PriceListEntry {
  return {
    priceListId: 'pl1',
    productId: 'p1',
    price: 80,
    currency: 'BRL',
    validFrom: null,
    validUntil: null,
    listValidFrom: null,
    listValidUntil: null,
    listActive: true,
    ...overrides,
  }
}

describe('resolveUnitPrice', () => {
  it('uses the catalog price when there is no entry', () => {
    expect(resolveUnitPrice(product, undefined, at)).toEqual({
      productId: 'p1',
      unitPrice: 100,
      source: 'CATALOG',
      priceListId: null,
      currency: 'BRL',
    })
  })

  it('uses the price list entry when valid', () => {
    const resolved = resolveUnitPrice(product, entry(), at)
    expect(resolved.unitPrice).toBe(80)
    expect(resolved.source).toBe('PRICE_LIST')
    expect(resolved.priceListId).toBe('pl1')
  })

  it('falls back to the catalog when the list is inactive', () => {
    expect(
      resolveUnitPrice(product, entry({ listActive: false }), at).source,
    ).toBe('CATALOG')
  })

  it('falls back when the list or the entry is outside its validity', () => {
    const expired = new Date('2026-01-01T00:00:00Z')
    const future = new Date('2027-01-01T00:00:00Z')
    expect(
      resolveUnitPrice(product, entry({ listValidUntil: expired }), at).source,
    ).toBe('CATALOG')
    expect(
      resolveUnitPrice(product, entry({ validFrom: future }), at).source,
    ).toBe('CATALOG')
  })

  it('ignores an entry that belongs to another product', () => {
    expect(
      resolveUnitPrice(product, entry({ productId: 'other' }), at).source,
    ).toBe('CATALOG')
  })
})

describe('summarizeLineItems', () => {
  it('returns zeros for no items', () => {
    expect(summarizeLineItems([])).toEqual({
      subtotal: 0,
      discountTotal: 0,
      total: 0,
      monthlyRecurring: 0,
      oneTime: 0,
    })
  })

  it('totals a monthly plan with a discount and a one-time setup', () => {
    const summary = summarizeLineItems([
      { quantity: 2, unitPrice: 100, discountPct: 10, billingType: 'MONTHLY' },
      { quantity: 1, unitPrice: 500, discountPct: 0, billingType: 'ONE_TIME' },
    ])
    expect(computeLineItemTotal(2, 100, 10)).toBe(180)
    expect(summary).toEqual({
      subtotal: 700,
      discountTotal: 20,
      total: 680,
      monthlyRecurring: 180,
      oneTime: 500,
    })
  })

  it('normalises a yearly plan to a monthly amount', () => {
    const summary = summarizeLineItems([
      { quantity: 1, unitPrice: 1200, discountPct: 0, billingType: 'YEARLY' },
    ])
    expect(summary.monthlyRecurring).toBe(100)
    expect(summary.total).toBe(1200)
  })
})
