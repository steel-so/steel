import { describe, expect, it } from 'vitest'
import { UpdateCrmCloseDatePolicySchema } from '../crm-close-date-policy.schema'

describe('UpdateCrmCloseDatePolicySchema', () => {
  it('accepts either field alone', () => {
    expect(
      UpdateCrmCloseDatePolicySchema.safeParse({ warningEnabled: false })
        .success,
    ).toBe(true)
    expect(
      UpdateCrmCloseDatePolicySchema.safeParse({ lateStageProbability: 70 })
        .success,
    ).toBe(true)
  })

  it('rejects an empty body and out-of-range thresholds', () => {
    expect(UpdateCrmCloseDatePolicySchema.safeParse({}).success).toBe(false)
    expect(
      UpdateCrmCloseDatePolicySchema.safeParse({ lateStageProbability: 0 })
        .success,
    ).toBe(false)
    expect(
      UpdateCrmCloseDatePolicySchema.safeParse({ lateStageProbability: 101 })
        .success,
    ).toBe(false)
    expect(
      UpdateCrmCloseDatePolicySchema.safeParse({ lateStageProbability: 50.5 })
        .success,
    ).toBe(false)
  })
})
