import { describe, expect, it } from 'vitest'
import {
  type ContractLike,
  contractDueAt,
  contractMrr,
  contractsFromLineItems,
  inactivityCutoff,
  inactivityVerdict,
  isContractLive,
  summarizeContracts,
} from '../crm-customer-rules'

const NOW = new Date('2026-12-14T12:00:00.000Z')
const DAY = 86_400_000
const inDays = (n: number) => new Date(NOW.getTime() + n * DAY)

function contract(overrides: Partial<ContractLike> = {}): ContractLike {
  return {
    name: 'Internet 500MB',
    value: 120,
    billingType: 'MONTHLY',
    status: 'ACTIVE',
    endDate: null,
    renewalDate: null,
    ...overrides,
  }
}

describe('contract helpers', () => {
  it('turns every billing type into its monthly revenue', () => {
    expect(contractMrr(contract({ value: 120 }))).toBe(120)
    expect(contractMrr(contract({ billingType: 'YEARLY', value: 1200 }))).toBe(
      100,
    )
    expect(contractMrr(contract({ billingType: 'ONE_TIME' }))).toBe(0)
  })

  it('is live only while active and before its end date', () => {
    expect(isContractLive(contract(), NOW)).toBe(true)
    expect(isContractLive(contract({ endDate: inDays(5) }), NOW)).toBe(true)
    expect(isContractLive(contract({ endDate: inDays(-1) }), NOW)).toBe(false)
    expect(isContractLive(contract({ status: 'CANCELED' }), NOW)).toBe(false)
    expect(isContractLive(contract({ status: 'EXPIRED' }), NOW)).toBe(false)
    expect(isContractLive(contract({ status: 'RENEWED' }), NOW)).toBe(false)
  })

  it('is due on the renewal date, else on the end date', () => {
    expect(
      contractDueAt(contract({ renewalDate: inDays(10), endDate: inDays(20) })),
    ).toEqual(inDays(10))
    expect(contractDueAt(contract({ endDate: inDays(20) }))).toEqual(inDays(20))
    expect(contractDueAt(contract())).toBeNull()
  })
})

describe('summarizeContracts', () => {
  it('sums only the live contracts and picks the nearest due date', () => {
    const summary = summarizeContracts(
      [
        contract({ name: 'Internet', value: 100, renewalDate: inDays(30) }),
        contract({ name: 'Telefonia', value: 50, renewalDate: inDays(10) }),
        contract({
          name: 'Implantação',
          billingType: 'ONE_TIME',
          value: 300,
        }),
        contract({ name: 'Antigo', value: 999, status: 'CANCELED' }),
        contract({ name: 'Vencido', value: 80, endDate: inDays(-3) }),
      ],
      NOW,
    )

    expect(summary).toEqual({
      products: ['Internet', 'Telefonia', 'Implantação'],
      activeContracts: 3,
      mrr: 150,
      totalValue: 450,
      nextDueAt: inDays(10),
    })
  })

  it('is empty without contracts', () => {
    expect(summarizeContracts([], NOW)).toEqual({
      products: [],
      activeContracts: 0,
      mrr: 0,
      totalValue: 0,
      nextDueAt: null,
    })
  })

  it('lists a product bought twice once', () => {
    const summary = summarizeContracts(
      [contract({ name: 'Internet' }), contract({ name: 'Internet' })],
      NOW,
    )
    expect(summary.products).toEqual(['Internet'])
    expect(summary.activeContracts).toBe(2)
  })
})

describe('contractsFromLineItems', () => {
  it('renews recurring items each period and leaves one-time ones open', () => {
    const start = new Date('2026-01-31T00:00:00.000Z')
    const result = contractsFromLineItems(
      [
        {
          id: 'li1',
          productId: 'p1',
          name: 'Plano mensal',
          total: 99,
          billingType: 'MONTHLY',
        },
        {
          id: 'li2',
          productId: null,
          name: 'Plano anual',
          total: 990,
          billingType: 'YEARLY',
        },
        {
          id: 'li3',
          productId: 'p3',
          name: 'Instalação',
          total: 200,
          billingType: 'ONE_TIME',
        },
      ],
      start,
    )

    expect(result.map((c) => [c.lineItemId, c.autoRenew])).toEqual([
      ['li1', true],
      ['li2', true],
      ['li3', false],
    ])
    expect(result[0]).toMatchObject({
      productId: 'p1',
      name: 'Plano mensal',
      value: 99,
      startDate: start,
      endDate: null,
    })
    expect(result[1].renewalDate?.getUTCFullYear()).toBe(2027)
    expect(result[2].renewalDate).toBeNull()
  })
})

describe('inactivityVerdict', () => {
  const cutoff = inactivityCutoff(NOW, 90)

  it('counts the days back from now', () => {
    expect(cutoff).toEqual(inDays(-90))
  })

  const facts = (overrides = {}) => ({
    status: 'ACTIVE' as const,
    statusAuto: false,
    hasLiveContract: false,
    lastActivityAt: inDays(-120),
    ...overrides,
  })

  it('inactivates an active customer with no contract and no activity', () => {
    expect(inactivityVerdict(facts(), cutoff)).toBe('INACTIVATE')
  })

  it('keeps a customer with a live contract however old the activity is', () => {
    expect(inactivityVerdict(facts({ hasLiveContract: true }), cutoff)).toBe(
      'KEEP',
    )
  })

  it('keeps a customer with recent activity', () => {
    expect(
      inactivityVerdict(facts({ lastActivityAt: inDays(-10) }), cutoff),
    ).toBe('KEEP')
  })

  it('treats exactly the cutoff as still active', () => {
    expect(inactivityVerdict(facts({ lastActivityAt: cutoff }), cutoff)).toBe(
      'KEEP',
    )
  })

  it('reactivates what the worker inactivated once a contract is live', () => {
    expect(
      inactivityVerdict(
        facts({ status: 'INACTIVE', statusAuto: true, hasLiveContract: true }),
        cutoff,
      ),
    ).toBe('REACTIVATE')
  })

  it('leaves a manual inactivation alone, with or without contract', () => {
    expect(
      inactivityVerdict(
        facts({ status: 'INACTIVE', hasLiveContract: true }),
        cutoff,
      ),
    ).toBe('KEEP')
  })

  it('keeps an automatic inactive customer inactive while it has no contract', () => {
    expect(
      inactivityVerdict(
        facts({ status: 'INACTIVE', statusAuto: true }),
        cutoff,
      ),
    ).toBe('KEEP')
  })
})
