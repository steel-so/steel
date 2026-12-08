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

describe('rating, archive and member schemas', () => {
  it('should accept a rating from 0 to 10 and reject the rest', async () => {
    const { CreateCrmMailingListSchema, UpdateCrmMailingListSchema } =
      await import('../crm-mailing-list.schema')
    expect(
      CreateCrmMailingListSchema.safeParse({ name: 'A', rating: 0 }).success,
    ).toBe(true)
    expect(
      CreateCrmMailingListSchema.safeParse({ name: 'A', rating: 10 }).success,
    ).toBe(true)
    expect(
      CreateCrmMailingListSchema.safeParse({ name: 'A', rating: 11 }).success,
    ).toBe(false)
    expect(
      CreateCrmMailingListSchema.safeParse({ name: 'A', rating: 7.5 }).success,
    ).toBe(false)
    expect(
      UpdateCrmMailingListSchema.safeParse({ rating: null, archived: true })
        .success,
    ).toBe(true)
  })

  it('should require e-mail or phone on every imported row', async () => {
    const { ImportCrmMailingListMembersSchema } = await import(
      '../crm-mailing-list.schema'
    )
    expect(
      ImportCrmMailingListMembersSchema.safeParse({ members: [{ name: 'x' }] })
        .success,
    ).toBe(false)
    expect(
      ImportCrmMailingListMembersSchema.safeParse({
        members: [{ phone: '+5511999990000' }],
      }).success,
    ).toBe(true)
  })

  it('should reject an unknown member status', async () => {
    const { UpdateCrmMailingListMemberSchema } = await import(
      '../crm-mailing-list.schema'
    )
    expect(
      UpdateCrmMailingListMemberSchema.safeParse({ status: 'PAUSED' }).success,
    ).toBe(false)
    expect(
      UpdateCrmMailingListMemberSchema.safeParse({ status: 'INACTIVE' })
        .success,
    ).toBe(true)
  })
})
