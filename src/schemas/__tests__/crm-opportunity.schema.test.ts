import { describe, expect, it } from 'vitest'
import {
  CreateCrmOpportunityLineItemSchema,
  CreateCrmOpportunitySchema,
  ReorderCrmOpportunitiesSchema,
  UpdateCrmOpportunityLineItemSchema,
  UpdateCrmOpportunitySchema,
} from '../crm-opportunity.schema'

describe('CreateCrmOpportunitySchema', () => {
  it('should accept a minimal valid payload', () => {
    const result = CreateCrmOpportunitySchema.safeParse({
      name: 'Negócio X',
      pipelineId: 'pl1',
      stageId: 'stg1',
    })
    expect(result.success).toBe(true)
  })

  it('should accept a payload with no pipeline/stage — the service resolves the workspace default', () => {
    const result = CreateCrmOpportunitySchema.safeParse({ name: 'Negócio X' })
    expect(result.success).toBe(true)
  })

  it('should accept stageId without pipelineId — the service rejects this combination, not the schema', () => {
    const result = CreateCrmOpportunitySchema.safeParse({
      name: 'Negócio X',
      stageId: 'stg1',
    })
    expect(result.success).toBe(true)
  })

  it('should coerce closeDate to a Date', () => {
    const result = CreateCrmOpportunitySchema.safeParse({
      name: 'Negócio X',
      pipelineId: 'pl1',
      stageId: 'stg1',
      closeDate: '2026-08-01',
    })
    expect(result.success).toBe(true)
    expect(result.data?.closeDate).toBeInstanceOf(Date)
  })
})

describe('CreateCrmOpportunitySchema — lineItems', () => {
  it('should accept several linked items and apply defaults', () => {
    const result = CreateCrmOpportunitySchema.safeParse({
      name: 'Negócio',
      lineItems: [{ productId: 'p1' }, { productId: 'p2', quantity: 3 }],
    })
    expect(result.success).toBe(true)
    expect(result.data?.lineItems?.[0]).toEqual({
      productId: 'p1',
      quantity: 1,
      discountPct: 0,
    })
  })

  it('should reject an item without productId or with zero quantity', () => {
    expect(
      CreateCrmOpportunitySchema.safeParse({ name: 'N', lineItems: [{}] })
        .success,
    ).toBe(false)
    expect(
      CreateCrmOpportunitySchema.safeParse({
        name: 'N',
        lineItems: [{ productId: 'p1', quantity: 0 }],
      }).success,
    ).toBe(false)
  })
})

describe('UpdateCrmOpportunitySchema', () => {
  it('should not require pipelineId', () => {
    const result = UpdateCrmOpportunitySchema.safeParse({ stageId: 'stg2' })
    expect(result.success).toBe(true)
  })

  it('should accept an empty payload', () => {
    expect(UpdateCrmOpportunitySchema.safeParse({}).success).toBe(true)
  })
})

describe('ReorderCrmOpportunitiesSchema', () => {
  it('should accept an optional stageId with a non-empty orderedIds', () => {
    expect(
      ReorderCrmOpportunitiesSchema.safeParse({
        stageId: 'stg1',
        orderedIds: ['a'],
      }).success,
    ).toBe(true)
  })

  it('should accept omitted stageId — reorders globally', () => {
    expect(
      ReorderCrmOpportunitiesSchema.safeParse({ orderedIds: ['a'] }).success,
    ).toBe(true)
  })

  it('should require a non-empty orderedIds', () => {
    expect(
      ReorderCrmOpportunitiesSchema.safeParse({ orderedIds: [] }).success,
    ).toBe(false)
  })
})

describe('CreateCrmOpportunityLineItemSchema', () => {
  it('should apply defaults', () => {
    const result = CreateCrmOpportunityLineItemSchema.safeParse({
      name: 'Licença Pro',
    })
    expect(result.success).toBe(true)
    expect(result.data?.quantity).toBe(1)
    expect(result.data?.unitPrice).toBe(0)
    expect(result.data?.discountPct).toBe(0)
    expect(result.data?.billingType).toBe('ONE_TIME')
  })

  it('should reject a discountPct above 100', () => {
    const result = CreateCrmOpportunityLineItemSchema.safeParse({
      name: 'Licença Pro',
      discountPct: 150,
    })
    expect(result.success).toBe(false)
  })

  it('should reject a quantity below 1', () => {
    const result = CreateCrmOpportunityLineItemSchema.safeParse({
      name: 'Licença Pro',
      quantity: 0,
    })
    expect(result.success).toBe(false)
  })
})

describe('UpdateCrmOpportunityLineItemSchema', () => {
  it('should accept an empty payload', () => {
    expect(UpdateCrmOpportunityLineItemSchema.safeParse({}).success).toBe(true)
  })

  it('should leave unitPrice undefined when omitted, not reset to 0', () => {
    const result = UpdateCrmOpportunityLineItemSchema.safeParse({
      quantity: 3,
    })
    expect(result.data?.unitPrice).toBeUndefined()
  })
})

describe('UpdateCrmOpportunitySchema — clearing optional fields', () => {
  it.each(['source', 'amount', 'closeDate'])(
    'should accept null to clear %s',
    (field) => {
      const result = UpdateCrmOpportunitySchema.safeParse({ [field]: null })
      expect(result.success).toBe(true)
      expect((result.data as Record<string, unknown>)[field]).toBeNull()
    },
  )

  it.each(['source'])('should normalize an emptied %s to null', (field) => {
    const result = UpdateCrmOpportunitySchema.safeParse({ [field]: '  ' })
    expect(result.success).toBe(true)
    expect((result.data as Record<string, unknown>)[field]).toBeNull()
  })

  it('should leave omitted optional fields undefined', () => {
    const result = UpdateCrmOpportunitySchema.safeParse({})
    expect(result.success).toBe(true)
    expect(result.data).not.toHaveProperty('source')
  })
})
