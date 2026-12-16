import { describe, expect, it } from 'vitest'
import {
  UpdateApolloKeywordSchema,
  UpdateApolloSegmentSchema,
} from '../apollo-catalog.schema'

describe('UpdateApolloSegmentSchema', () => {
  it('accepts a partial edit', () => {
    const parsed = UpdateApolloSegmentSchema.safeParse({
      naicsCodes: ['62', '31-33'],
      sicCodes: ['8062'],
    })
    expect(parsed.success).toBe(true)
  })

  it('rejects an empty edit and malformed codes', () => {
    expect(UpdateApolloSegmentSchema.safeParse({}).success).toBe(false)
    expect(
      UpdateApolloSegmentSchema.safeParse({ naicsCodes: ['6'] }).success,
    ).toBe(false)
    expect(
      UpdateApolloSegmentSchema.safeParse({ sicCodes: ['80'] }).success,
    ).toBe(false)
  })
})

describe('UpdateApolloKeywordSchema', () => {
  it('allows only ACTIVE and DISABLED', () => {
    expect(UpdateApolloKeywordSchema.safeParse({ status: 'ACTIVE' }).success)
      .toBe(true)
    expect(UpdateApolloKeywordSchema.safeParse({ status: 'PENDING' }).success)
      .toBe(false)
  })
})
