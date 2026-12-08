import { describe, expect, it } from 'vitest'
import {
  daysUntil,
  extendContractTerm,
  isRenewable,
  needsRenewalOpportunity,
  pickRenewalContract,
  type RenewalContractFacts,
  renewalBucket,
  renewalKpis,
  renewalNoticeKey,
  renewalNoticeStage,
  renewalPeriodMonths,
  shouldExpire,
  summarizeBuckets,
} from '../crm-customer-renewals'

const NOW = new Date('2026-12-21T12:00:00.000Z')
const day = (offset: number) => new Date(NOW.getTime() + offset * 86_400_000)

function contract(
  overrides: Partial<RenewalContractFacts> = {},
): RenewalContractFacts {
  return {
    billingType: 'YEARLY',
    status: 'ACTIVE',
    renewalStatus: 'PENDING',
    autoRenew: false,
    startDate: new Date('2026-01-10T12:00:00.000Z'),
    endDate: null,
    renewalDate: day(45),
    ...overrides,
  }
}

describe('daysUntil / renewalBucket', () => {
  it('counts calendar days and is negative when overdue', () => {
    expect(daysUntil(day(0), NOW)).toBe(0)
    expect(daysUntil(day(30), NOW)).toBe(30)
    expect(daysUntil(day(-1), NOW)).toBe(-1)
  })

  it.each([
    [-1, 'OVERDUE'],
    [0, 'D0_30'],
    [30, 'D0_30'],
    [31, 'D31_60'],
    [60, 'D31_60'],
    [61, 'D61_90'],
    [90, 'D61_90'],
    [91, 'LATER'],
  ] as const)('puts %i days in %s', (days, bucket) => {
    expect(renewalBucket(days)).toBe(bucket)
  })
})

describe('isRenewable', () => {
  it('needs a due date', () => {
    expect(isRenewable(contract({ renewalDate: null, endDate: null }))).toBe(
      false,
    )
    expect(isRenewable(contract({ renewalDate: null, endDate: day(10) }))).toBe(
      true,
    )
  })

  it('skips canceled and renewed contracts', () => {
    expect(isRenewable(contract({ status: 'CANCELED' }))).toBe(false)
    expect(isRenewable(contract({ status: 'RENEWED' }))).toBe(false)
    expect(isRenewable(contract({ status: 'EXPIRED' }))).toBe(true)
  })

  it('skips a rolling monthly contract with no end date', () => {
    expect(isRenewable(contract({ billingType: 'MONTHLY' }))).toBe(false)
    expect(
      isRenewable(contract({ billingType: 'MONTHLY', endDate: day(20) })),
    ).toBe(true)
  })
})

describe('needsRenewalOpportunity (scheduling window)', () => {
  it('stays quiet before the lead window opens', () => {
    expect(
      needsRenewalOpportunity(contract({ renewalDate: day(61) }), NOW, 60),
    ).toBe(false)
  })

  it('opens exactly N days before the due date', () => {
    expect(
      needsRenewalOpportunity(contract({ renewalDate: day(60) }), NOW, 60),
    ).toBe(true)
    expect(
      needsRenewalOpportunity(contract({ renewalDate: day(10) }), NOW, 60),
    ).toBe(true)
  })

  it('still opens one for an overdue active contract', () => {
    expect(
      needsRenewalOpportunity(contract({ renewalDate: day(-3) }), NOW, 60),
    ).toBe(true)
  })

  it('does not reopen a negotiation or a lost renewal', () => {
    for (const renewalStatus of [
      'IN_NEGOTIATION',
      'NOT_RENEWED',
      'CHURNED',
    ] as const) {
      expect(
        needsRenewalOpportunity(
          contract({ renewalStatus, renewalDate: day(10) }),
          NOW,
          60,
        ),
      ).toBe(false)
    }
  })

  it('counts a renewed contract again for its new term', () => {
    expect(
      needsRenewalOpportunity(
        contract({ renewalStatus: 'RENEWED', renewalDate: day(20) }),
        NOW,
        60,
      ),
    ).toBe(true)
  })

  it('ignores expired contracts', () => {
    expect(
      needsRenewalOpportunity(
        contract({ status: 'EXPIRED', renewalDate: day(-10) }),
        NOW,
        60,
      ),
    ).toBe(false)
  })
})

describe('shouldExpire', () => {
  it('expires an overdue contract that did not renew', () => {
    expect(shouldExpire(contract({ renewalDate: day(-1) }), NOW)).toBe(true)
    expect(
      shouldExpire(
        contract({ renewalStatus: 'IN_NEGOTIATION', renewalDate: day(-1) }),
        NOW,
      ),
    ).toBe(true)
  })

  it('keeps a contract due today or later', () => {
    expect(shouldExpire(contract({ renewalDate: day(0) }), NOW)).toBe(false)
    expect(shouldExpire(contract({ renewalDate: day(5) }), NOW)).toBe(false)
  })

  it('leaves auto-renewing and already decided contracts alone', () => {
    expect(
      shouldExpire(contract({ autoRenew: true, renewalDate: day(-5) }), NOW),
    ).toBe(false)
    expect(
      shouldExpire(
        contract({ renewalStatus: 'RENEWED', renewalDate: day(-5) }),
        NOW,
      ),
    ).toBe(false)
    expect(
      shouldExpire(
        contract({ renewalStatus: 'CHURNED', renewalDate: day(-5) }),
        NOW,
      ),
    ).toBe(false)
  })
})

describe('renewalNoticeStage', () => {
  it.each([
    [120, null],
    [91, null],
    [90, 90],
    [75, 90],
    [60, 60],
    [45, 60],
    [30, 30],
    [8, 30],
    [7, 7],
    [0, 7],
    [-1, 'EXPIRED'],
  ] as const)('at %i days the notice is %s', (days, stage) => {
    expect(renewalNoticeStage(days)).toBe(stage)
  })

  it('builds a key that is stable per contract, term and stage', () => {
    const due = new Date('2027-02-01T12:00:00.000Z')
    expect(renewalNoticeKey('c1', due, 30)).toBe(
      'crm-customer-renewal:c1:2027-02-01:30',
    )
    expect(renewalNoticeKey('c1', due, 30)).toBe(
      renewalNoticeKey('c1', due, 30),
    )
    expect(renewalNoticeKey('c1', due, 7)).not.toBe(
      renewalNoticeKey('c1', due, 30),
    )
  })
})

describe('extendContractTerm', () => {
  it('moves a yearly contract one year ahead', () => {
    const next = extendContractTerm(
      contract({
        endDate: new Date('2027-01-10T12:00:00.000Z'),
        renewalDate: new Date('2027-01-10T12:00:00.000Z'),
      }),
      NOW,
    )
    expect(next?.endDate?.toISOString()).toBe('2028-01-10T12:00:00.000Z')
    expect(next?.renewalDate?.toISOString()).toBe('2028-01-10T12:00:00.000Z')
  })

  it('moves a monthly contract with an end date one month ahead', () => {
    const next = extendContractTerm(
      contract({
        billingType: 'MONTHLY',
        endDate: new Date('2027-01-05T12:00:00.000Z'),
        renewalDate: null,
      }),
      NOW,
    )
    expect(next?.endDate?.toISOString()).toBe('2027-02-05T12:00:00.000Z')
    expect(next?.renewalDate).toBeNull()
  })

  it('clamps to the end of a shorter month', () => {
    const next = extendContractTerm(
      contract({
        billingType: 'MONTHLY',
        endDate: new Date('2027-01-31T12:00:00.000Z'),
        renewalDate: null,
      }),
      NOW,
    )
    expect(next?.endDate?.toISOString()).toBe('2027-02-28T12:00:00.000Z')
  })

  it('keeps going until a late renewal is no longer overdue', () => {
    const next = extendContractTerm(
      contract({
        endDate: null,
        renewalDate: new Date('2024-06-01T12:00:00.000Z'),
      }),
      NOW,
    )
    expect(next?.renewalDate?.toISOString()).toBe('2027-06-01T12:00:00.000Z')
  })

  it('renews a fixed-term one-time contract for its own length', () => {
    const base = {
      billingType: 'ONE_TIME' as const,
      startDate: new Date('2026-01-01T12:00:00.000Z'),
      endDate: new Date('2027-01-01T12:00:00.000Z'),
      renewalDate: null,
    }
    expect(renewalPeriodMonths(base)).toBe(12)
    expect(
      renewalPeriodMonths({
        ...base,
        endDate: new Date('2026-07-01T12:00:00.000Z'),
      }),
    ).toBe(6)
  })

  it('returns null for a contract with no due date', () => {
    expect(
      extendContractTerm(contract({ endDate: null, renewalDate: null }), NOW),
    ).toBeNull()
  })
})

describe('summarizeBuckets / renewalKpis', () => {
  const rows = [
    { value: 100, status: 'PENDING' as const, dueAt: day(-5) },
    { value: 200, status: 'IN_NEGOTIATION' as const, dueAt: day(10) },
    { value: 300, status: 'PENDING' as const, dueAt: day(45) },
    { value: 400, status: 'PENDING' as const, dueAt: day(80) },
    { value: 500, status: 'PENDING' as const, dueAt: day(200) },
  ]

  it('counts and sums every bucket in board order', () => {
    expect(summarizeBuckets(rows, NOW)).toEqual([
      { bucket: 'OVERDUE', count: 1, value: 100 },
      { bucket: 'D0_30', count: 1, value: 200 },
      { bucket: 'D31_60', count: 1, value: 300 },
      { bucket: 'D61_90', count: 1, value: 400 },
      { bucket: 'LATER', count: 1, value: 500 },
    ])
  })

  it('computes the renewal rate, renewed and churned values and value at risk', () => {
    const kpis = renewalKpis(
      [
        { value: 1000, status: 'RENEWED' },
        { value: 500, status: 'RENEWED' },
        { value: 300, status: 'NOT_RENEWED' },
        { value: 200, status: 'CHURNED' },
      ],
      rows,
      NOW,
    )
    expect(kpis).toEqual({
      renewedCount: 2,
      lostCount: 2,
      renewalRate: 0.5,
      renewedValue: 1500,
      churnedValue: 500,
      valueAtRisk: 1000,
    })
  })

  it('has no rate when nothing was decided', () => {
    expect(renewalKpis([], [], NOW).renewalRate).toBeNull()
  })
})

describe('pickRenewalContract', () => {
  const list = [
    { id: 'a', productId: 'p1', dueAt: day(50) },
    { id: 'b', productId: 'p2', dueAt: day(20) },
    { id: 'c', productId: null, dueAt: null },
  ]

  it('prefers the contract of the product', () => {
    expect(pickRenewalContract(list, 'p1')?.id).toBe('a')
  })

  it('falls back to the nearest due date', () => {
    expect(pickRenewalContract(list, 'other')?.id).toBe('b')
    expect(pickRenewalContract(list)?.id).toBe('b')
  })

  it('returns null without dated contracts', () => {
    expect(pickRenewalContract([list[2]])).toBeNull()
  })
})
