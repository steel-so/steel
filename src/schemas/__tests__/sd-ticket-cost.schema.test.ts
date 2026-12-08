import { describe, expect, it } from 'vitest'
import {
  CreateSdTicketCostSchema,
  SdQuantitySchema,
  UpdateSdTicketCostSchema,
} from '../sd-ticket-cost.schema'

describe('SdQuantitySchema', () => {
  it('should normalize numbers and comma strings to two decimals', () => {
    expect(SdQuantitySchema.parse(2)).toBe('2.00')
    expect(SdQuantitySchema.parse(' 1,5 ')).toBe('1.50')
    expect(SdQuantitySchema.parse('3.456')).toBe('3.46')
  })

  it('should reject zero, negatives, huge values and non numbers', () => {
    expect(SdQuantitySchema.safeParse(0).success).toBe(false)
    expect(SdQuantitySchema.safeParse(-1).success).toBe(false)
    expect(SdQuantitySchema.safeParse(10_000_000_000).success).toBe(false)
    expect(SdQuantitySchema.safeParse('abc').success).toBe(false)
  })
})

describe('CreateSdTicketCostSchema', () => {
  it('should apply the defaults', () => {
    const parsed = CreateSdTicketCostSchema.parse({
      description: 'Deslocamento',
      unitCost: '10',
    })
    expect(parsed).toMatchObject({
      category: 'OTHER',
      quantity: '1.00',
      unitCost: '10.00',
      billable: false,
    })
  })
})

describe('UpdateSdTicketCostSchema', () => {
  it('should reject an empty update and accept a partial one', () => {
    expect(UpdateSdTicketCostSchema.safeParse({}).success).toBe(false)
    expect(UpdateSdTicketCostSchema.safeParse({ billable: true }).success).toBe(
      true,
    )
  })
})
