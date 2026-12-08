import { describe, expect, it } from 'vitest'
import {
  CreateCrmCustomerContractSchema,
  CreateCrmCustomerSchema,
  SetCrmCustomerStatusSchema,
  UpdateCrmCustomerContractSchema,
} from '../crm-customer-record.schema'

describe('CreateCrmCustomerSchema', () => {
  it('needs a person or a company', () => {
    expect(CreateCrmCustomerSchema.safeParse({}).success).toBe(false)
    expect(CreateCrmCustomerSchema.safeParse({ personId: 'p1' }).success).toBe(
      true,
    )
    expect(CreateCrmCustomerSchema.safeParse({ companyId: 'c1' }).success).toBe(
      true,
    )
  })
})

describe('SetCrmCustomerStatusSchema', () => {
  it('asks the reason only to inactivate', () => {
    expect(
      SetCrmCustomerStatusSchema.safeParse({ status: 'ACTIVE' }).success,
    ).toBe(true)
    expect(
      SetCrmCustomerStatusSchema.safeParse({ status: 'INACTIVE' }).success,
    ).toBe(false)
    expect(
      SetCrmCustomerStatusSchema.safeParse({
        status: 'INACTIVE',
        reason: 'Cancelou',
      }).success,
    ).toBe(true)
  })
})

describe('contract schemas', () => {
  it('fills the defaults of a new contract', () => {
    const parsed = CreateCrmCustomerContractSchema.parse({ name: 'Internet' })
    expect(parsed).toMatchObject({
      value: 0,
      billingType: 'ONE_TIME',
      status: 'ACTIVE',
      autoRenew: false,
    })
    expect(parsed.startDate).toBeInstanceOf(Date)
  })

  it('refuses an end before the start', () => {
    expect(
      CreateCrmCustomerContractSchema.safeParse({
        name: 'Internet',
        startDate: '2026-12-10',
        endDate: '2026-12-01',
      }).success,
    ).toBe(false)
  })

  it('accepts a null end date and needs one field to update', () => {
    expect(
      UpdateCrmCustomerContractSchema.safeParse({ endDate: null }).success,
    ).toBe(true)
    expect(UpdateCrmCustomerContractSchema.safeParse({}).success).toBe(false)
  })
})
