import { describe, expect, it } from 'vitest'
import {
  CreateCrmCustomerOpportunitySchema,
  ListCrmRenewalsSchema,
  UpdateCrmRenewalStatusSchema,
} from '../crm-customer-growth.schema'
import {
  CreateCrmProductRelationSchema,
  UpdateCrmProductRelationSchema,
} from '../crm-product-relation.schema'

describe('CreateCrmCustomerOpportunitySchema', () => {
  it.each(['NEW_BUSINESS', 'UPSELL', 'CROSS_SELL', 'RENEWAL'])(
    'accepts the %s kind',
    (kind) => {
      expect(
        CreateCrmCustomerOpportunitySchema.safeParse({ kind }).success,
      ).toBe(true)
    },
  )

  it('rejects a missing or unknown kind', () => {
    expect(CreateCrmCustomerOpportunitySchema.safeParse({}).success).toBe(false)
    expect(
      CreateCrmCustomerOpportunitySchema.safeParse({ kind: 'OTHER' }).success,
    ).toBe(false)
  })

  it('rejects a negative price', () => {
    expect(
      CreateCrmCustomerOpportunitySchema.safeParse({
        kind: 'UPSELL',
        unitPrice: -1,
      }).success,
    ).toBe(false)
  })
})

describe('ListCrmRenewalsSchema', () => {
  it('defaults the KPI period to 90 days', () => {
    expect(ListCrmRenewalsSchema.parse({}).periodDays).toBe(90)
  })

  it('coerces the period and rejects out-of-range values', () => {
    expect(ListCrmRenewalsSchema.parse({ periodDays: '30' }).periodDays).toBe(
      30,
    )
    expect(ListCrmRenewalsSchema.safeParse({ periodDays: 3 }).success).toBe(
      false,
    )
  })

  it('validates the bucket and status filters', () => {
    expect(
      ListCrmRenewalsSchema.safeParse({ bucket: 'D31_60', status: 'PENDING' })
        .success,
    ).toBe(true)
    expect(ListCrmRenewalsSchema.safeParse({ bucket: 'D99' }).success).toBe(
      false,
    )
  })
})

describe('UpdateCrmRenewalStatusSchema', () => {
  it('requires a churn reason for a lost renewal', () => {
    for (const renewalStatus of ['NOT_RENEWED', 'CHURNED']) {
      expect(
        UpdateCrmRenewalStatusSchema.safeParse({ renewalStatus }).success,
      ).toBe(false)
      expect(
        UpdateCrmRenewalStatusSchema.safeParse({
          renewalStatus,
          churnReason: 'Preço',
        }).success,
      ).toBe(true)
    }
  })

  it('does not need one for the other statuses', () => {
    for (const renewalStatus of ['PENDING', 'IN_NEGOTIATION', 'RENEWED']) {
      expect(
        UpdateCrmRenewalStatusSchema.safeParse({ renewalStatus }).success,
      ).toBe(true)
    }
  })
})

describe('product relation schemas', () => {
  it('accepts a relation with optional age and note', () => {
    expect(
      CreateCrmProductRelationSchema.safeParse({
        relatedProductId: 'p2',
        relation: 'UPGRADE',
        minContractAgeDays: 90,
        note: 'x',
      }).success,
    ).toBe(true)
    expect(
      CreateCrmProductRelationSchema.safeParse({
        relatedProductId: 'p2',
        relation: 'COMPLEMENT',
      }).success,
    ).toBe(true)
  })

  it('rejects an unknown relation and a negative age', () => {
    expect(
      CreateCrmProductRelationSchema.safeParse({
        relatedProductId: 'p2',
        relation: 'BUNDLE',
      }).success,
    ).toBe(false)
    expect(
      CreateCrmProductRelationSchema.safeParse({
        relatedProductId: 'p2',
        relation: 'UPGRADE',
        minContractAgeDays: -1,
      }).success,
    ).toBe(false)
  })

  it('needs at least one field to update', () => {
    expect(UpdateCrmProductRelationSchema.safeParse({}).success).toBe(false)
    expect(
      UpdateCrmProductRelationSchema.safeParse({ note: null }).success,
    ).toBe(true)
  })
})
