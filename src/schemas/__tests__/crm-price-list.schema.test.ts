import { describe, expect, it } from 'vitest'
import {
  CreateCrmPriceListSchema,
  ReplaceCrmPriceListItemsSchema,
  ResolveCrmPricesSchema,
  UpdateCrmPriceListSchema,
} from '../crm-price-list.schema'

describe('CreateCrmPriceListSchema', () => {
  it('defaults currency to BRL and active to true', () => {
    const dto = CreateCrmPriceListSchema.parse({ name: 'Varejo' })
    expect(dto.currency).toBe('BRL')
    expect(dto.active).toBe(true)
  })

  it('requires a name', () => {
    expect(CreateCrmPriceListSchema.safeParse({ name: '' }).success).toBe(false)
  })

  it('rejects a validity that ends before it starts', () => {
    const result = CreateCrmPriceListSchema.safeParse({
      name: 'Promo',
      validFrom: '2026-12-31',
      validUntil: '2026-01-01',
    })
    expect(result.success).toBe(false)
  })
})

describe('UpdateCrmPriceListSchema', () => {
  it('accepts clearing the validity with null', () => {
    const dto = UpdateCrmPriceListSchema.parse({
      validFrom: null,
      validUntil: null,
    })
    expect(dto.validFrom).toBeNull()
  })
})

describe('ReplaceCrmPriceListItemsSchema', () => {
  it('accepts distinct products with non-negative prices', () => {
    const result = ReplaceCrmPriceListItemsSchema.safeParse({
      items: [
        { productId: 'p1', price: 10 },
        { productId: 'p2', price: 0 },
      ],
    })
    expect(result.success).toBe(true)
  })

  it('rejects a repeated product and negative prices', () => {
    expect(
      ReplaceCrmPriceListItemsSchema.safeParse({
        items: [
          { productId: 'p1', price: 10 },
          { productId: 'p1', price: 12 },
        ],
      }).success,
    ).toBe(false)
    expect(
      ReplaceCrmPriceListItemsSchema.safeParse({
        items: [{ productId: 'p1', price: -1 }],
      }).success,
    ).toBe(false)
  })
})

describe('ResolveCrmPricesSchema', () => {
  it('splits and de-duplicates the product ids', () => {
    const dto = ResolveCrmPricesSchema.parse({ productIds: 'a,b,a' })
    expect(dto.productIds).toEqual(['a', 'b'])
    expect(dto.priceListId).toBeUndefined()
  })

  it('requires at least one product id', () => {
    expect(ResolveCrmPricesSchema.safeParse({ productIds: '' }).success).toBe(
      false,
    )
  })
})
