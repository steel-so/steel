import { describe, expect, it } from 'vitest'
import {
  AddCrmMailingListMemberSchema,
  CreateCrmMailingListSchema,
  UpdateCrmMailingListSchema,
} from '../crm-mailing-list.schema'

describe('CreateCrmMailingListSchema', () => {
  it('should reject when name is missing', () => {
    expect(CreateCrmMailingListSchema.safeParse({}).success).toBe(false)
  })
})

describe('UpdateCrmMailingListSchema', () => {
  it('should accept an empty payload', () => {
    expect(UpdateCrmMailingListSchema.safeParse({}).success).toBe(true)
  })
})

describe('AddCrmMailingListMemberSchema', () => {
  it('should reject an invalid email', () => {
    expect(
      AddCrmMailingListMemberSchema.safeParse({ email: 'invalid' }).success,
    ).toBe(false)
  })

  it('should accept a valid email', () => {
    expect(
      AddCrmMailingListMemberSchema.safeParse({ email: 'jane@acme.com' })
        .success,
    ).toBe(true)
  })

  it('should accept a phone-only member and reject one with neither', () => {
    expect(
      AddCrmMailingListMemberSchema.safeParse({ phone: '+5513999990000' })
        .success,
    ).toBe(true)
    expect(
      AddCrmMailingListMemberSchema.safeParse({ name: 'Jane' }).success,
    ).toBe(false)
  })
})
