import { describe, expect, it } from 'vitest'
import {
  CreateCrmOpportunitySchema,
  ReopenCrmOpportunitySchema,
  UpdateCrmOpportunitySchema,
} from '../crm-opportunity.schema'

describe('opportunity lead, product and loss fields', () => {
  it('accepts leadId, productId and allowDuplicateProduct on create', () => {
    const result = CreateCrmOpportunitySchema.safeParse({
      name: 'Plano Pro',
      leadId: 'lead1',
      productId: 'prod1',
      allowDuplicateProduct: true,
    })
    expect(result.success).toBe(true)
    expect(result.data).toMatchObject({
      leadId: 'lead1',
      productId: 'prod1',
      allowDuplicateProduct: true,
    })
  })

  it('rejects an empty leadId', () => {
    expect(
      CreateCrmOpportunitySchema.safeParse({ name: 'X', leadId: '' }).success,
    ).toBe(false)
  })

  it('lets an update unlink the lead and the product with null', () => {
    const result = UpdateCrmOpportunitySchema.safeParse({
      leadId: null,
      productId: null,
    })
    expect(result.success).toBe(true)
  })

  it.each([
    'PRICE',
    'COMPETITOR_HIRED',
    'NO_BUDGET',
    'NO_INTEREST',
    'NO_RESPONSE',
    'PRODUCT_MISMATCH',
    'PROJECT_CANCELED',
    'PROJECT_POSTPONED',
  ])('accepts the loss reason %s', (lossReason) => {
    expect(
      UpdateCrmOpportunitySchema.safeParse({ stageId: 's1', lossReason })
        .success,
    ).toBe(true)
  })

  it('rejects a loss reason outside the fixed list', () => {
    expect(
      UpdateCrmOpportunitySchema.safeParse({ lossReason: 'BORED' }).success,
    ).toBe(false)
  })

  it('coerces the resume date and caps the detail at 1000 chars', () => {
    const parsed = UpdateCrmOpportunitySchema.safeParse({
      lossReason: 'PROJECT_POSTPONED',
      lossResumeAt: '2027-03-01',
    })
    expect(parsed.data?.lossResumeAt).toBeInstanceOf(Date)
    expect(
      UpdateCrmOpportunitySchema.safeParse({
        lossReason: 'PRICE',
        lossDetail: 'x'.repeat(1001),
      }).success,
    ).toBe(false)
  })
})

describe('ReopenCrmOpportunitySchema', () => {
  it('requires a non-blank reason', () => {
    expect(ReopenCrmOpportunitySchema.safeParse({}).success).toBe(false)
    expect(
      ReopenCrmOpportunitySchema.safeParse({ reason: '   ' }).success,
    ).toBe(false)
  })

  it('accepts a trimmed reason with an optional target stage', () => {
    const result = ReopenCrmOpportunitySchema.safeParse({
      reason: ' Cliente voltou ',
      stageId: 's1',
    })
    expect(result.data).toEqual({ reason: 'Cliente voltou', stageId: 's1' })
  })
})
