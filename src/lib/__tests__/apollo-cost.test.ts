import { describe, expect, it, vi } from 'vitest'

vi.mock('@/src/lib/integrations/apollo-webhook', () => ({
  APOLLO_PHONE_CREDITS: 8,
}))

import { estimateApolloCredits } from '@/src/lib/integrations/apollo-cost'

const sample = { checked: 10, new: 8, withPhone: 5 }

describe('estimateApolloCredits', () => {
  it('charges 1 credit per new person; the ceiling is new x 9', () => {
    const estimate = estimateApolloCredits({
      totalEntries: 200,
      revealPhones: false,
      sample,
    })

    expect(estimate.quantity).toBe(200)
    expect(estimate.estimatedNew).toBe(160)
    expect(estimate.credits).toEqual({
      expected: 160,
      maxWithoutPhones: 160,
      max: 1440,
    })
  })

  it('adds 8 credits per phone when revealing', () => {
    const estimate = estimateApolloCredits({
      totalEntries: 200,
      requested: 100,
      revealPhones: true,
      sample,
    })

    // 80 new, half may have a phone: 80 + 40 * 8; ceiling 80 * 9.
    expect(estimate.credits).toEqual({
      expected: 400,
      maxWithoutPhones: 80,
      max: 720,
    })
    expect(estimate.perPhoneCredits).toBe(8)
  })

  it('caps the quantity at the search total and the import limit', () => {
    expect(
      estimateApolloCredits({
        totalEntries: 50,
        requested: 500,
        revealPhones: false,
        sample,
      }).quantity,
    ).toBe(50)
    expect(
      estimateApolloCredits({
        totalEntries: 50_000,
        revealPhones: false,
        sample,
      }).quantity,
    ).toBe(1000)
  })

  it('assumes everybody is new when there is no sample', () => {
    const estimate = estimateApolloCredits({
      totalEntries: 30,
      revealPhones: false,
      sample: { checked: 0, new: 0, withPhone: 0 },
    })

    expect(estimate.credits).toEqual({
      expected: 30,
      maxWithoutPhones: 30,
      max: 270,
    })
  })

  it('is zero for an empty result', () => {
    const estimate = estimateApolloCredits({
      totalEntries: 0,
      revealPhones: true,
      sample: { checked: 0, new: 0, withPhone: 0 },
    })

    expect(estimate.credits).toEqual({
      expected: 0,
      maxWithoutPhones: 0,
      max: 0,
    })
  })
})
