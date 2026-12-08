import { describe, expect, it } from 'vitest'
import {
  toCrmPriceListDTO,
  toCrmPriceListItemDTO,
} from '../crm-price-list.mapper'

const date = new Date('2026-01-02T03:04:05.000Z')
const iso = date.toISOString()

const item = (over: Record<string, unknown> = {}) =>
  ({
    id: 'i1',
    priceListId: 'l1',
    productId: 'p1',
    price: '10.5',
    validFrom: null,
    validUntil: null,
    ...over,
  }) as never

const list = (over: Record<string, unknown> = {}) =>
  ({
    id: 'l1',
    workspaceId: 'w1',
    name: 'Tabela',
    currency: 'BRL',
    active: true,
    validFrom: null,
    validUntil: null,
    createdById: 'u1',
    createdAt: date,
    updatedAt: date,
    ...over,
  }) as never

describe('toCrmPriceListItemDTO', () => {
  it('converts the price and keeps null validity', () => {
    expect(toCrmPriceListItemDTO(item())).toEqual({
      id: 'i1',
      priceListId: 'l1',
      productId: 'p1',
      price: 10.5,
      validFrom: null,
      validUntil: null,
    })
  })

  it('serializes validity dates', () => {
    const dto = toCrmPriceListItemDTO(
      item({ validFrom: date, validUntil: date }),
    )
    expect(dto.validFrom).toBe(iso)
    expect(dto.validUntil).toBe(iso)
  })
})

describe('toCrmPriceListDTO', () => {
  it('defaults items to an empty list', () => {
    const dto = toCrmPriceListDTO(list())
    expect(dto.items).toEqual([])
    expect(dto.validFrom).toBeNull()
    expect(dto.createdAt).toBe(iso)
  })

  it('maps dates and items', () => {
    const dto = toCrmPriceListDTO(
      list({ validFrom: date, validUntil: date, items: [item()] }),
    )
    expect(dto.validFrom).toBe(iso)
    expect(dto.validUntil).toBe(iso)
    expect(dto.items).toHaveLength(1)
    expect(dto.items[0].price).toBe(10.5)
  })
})
