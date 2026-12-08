import { describe, expect, it } from 'vitest'
import {
  type CatalogEntry,
  computeCoOccurrence,
  type RecommendationInput,
  type RecommendationRule,
  rankRecommendations,
  suggestedKindFor,
} from '../crm-customer-recommendations'

const NOW = new Date('2026-12-21T12:00:00.000Z')
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000)

const catalog = new Map<string, CatalogEntry>(
  [
    ['internet', 'Internet 500 Mega'],
    ['internet-1g', 'Internet 1 Giga'],
    ['voip', 'Telefonia VoIP'],
    ['backup', 'Backup em nuvem'],
    ['wifi', 'Wi-Fi gerenciado'],
  ].map(([id, name]) => [id, { id, name, active: true }]),
)

function rule(overrides: Partial<RecommendationRule>): RecommendationRule {
  return {
    productId: 'internet',
    relatedProductId: 'voip',
    relation: 'COMPLEMENT',
    minContractAgeDays: null,
    note: null,
    ...overrides,
  }
}

function input(overrides: Partial<RecommendationInput>): RecommendationInput {
  return {
    holdings: [{ productId: 'internet', startDate: daysAgo(200) }],
    rules: [],
    coOccurrence: [],
    buyerCounts: new Map(),
    negotiatingProductIds: new Set(),
    catalog,
    now: NOW,
    ...overrides,
  }
}

describe('rule suggestions', () => {
  it('suggests what a rule relates to a product the customer holds', () => {
    const [first] = rankRecommendations(
      input({ rules: [rule({ note: 'Combo residencial' })] }),
    )
    expect(first).toMatchObject({
      productId: 'voip',
      relation: 'COMPLEMENT',
      kind: 'CROSS_SELL',
      source: 'RULE',
      basedOnProductId: 'internet',
      note: 'Combo residencial',
    })
  })

  it('maps an upgrade to an upsell and the rest to cross-sell', () => {
    expect(suggestedKindFor('UPGRADE')).toBe('UPSELL')
    expect(suggestedKindFor('COMPLEMENT')).toBe('CROSS_SELL')
    expect(suggestedKindFor('CROSS_SELL')).toBe('CROSS_SELL')
    const [first] = rankRecommendations(
      input({
        rules: [rule({ relatedProductId: 'internet-1g', relation: 'UPGRADE' })],
      }),
    )
    expect(first.kind).toBe('UPSELL')
  })

  it('ignores a rule whose source product the customer does not hold', () => {
    expect(
      rankRecommendations(input({ rules: [rule({ productId: 'backup' })] })),
    ).toEqual([])
  })

  it('waits for the minimum contract age', () => {
    const young = input({
      holdings: [{ productId: 'internet', startDate: daysAgo(30) }],
      rules: [rule({ minContractAgeDays: 90 })],
    })
    expect(rankRecommendations(young)).toEqual([])
    expect(
      rankRecommendations({
        ...young,
        holdings: [{ productId: 'internet', startDate: daysAgo(90) }],
      }),
    ).toHaveLength(1)
  })

  it('measures the age from the oldest contract of the product', () => {
    const list = rankRecommendations(
      input({
        holdings: [
          { productId: 'internet', startDate: daysAgo(10) },
          { productId: 'internet', startDate: daysAgo(400) },
        ],
        rules: [rule({ minContractAgeDays: 365 })],
      }),
    )
    expect(list).toHaveLength(1)
  })
})

describe('exclusions', () => {
  it('drops products the customer already has', () => {
    const list = rankRecommendations(
      input({
        holdings: [
          { productId: 'internet', startDate: daysAgo(200) },
          { productId: 'voip', startDate: daysAgo(100) },
        ],
        rules: [rule({})],
      }),
    )
    expect(list).toEqual([])
  })

  it('drops products already in an active negotiation', () => {
    const list = rankRecommendations(
      input({
        rules: [rule({}), rule({ relatedProductId: 'backup' })],
        negotiatingProductIds: new Set(['voip']),
      }),
    )
    expect(list.map((item) => item.productId)).toEqual(['backup'])
  })

  it('drops inactive and unknown products', () => {
    const withInactive = new Map(catalog)
    withInactive.set('voip', {
      id: 'voip',
      name: 'Telefonia VoIP',
      active: false,
    })
    expect(
      rankRecommendations(
        input({
          catalog: withInactive,
          rules: [rule({}), rule({ relatedProductId: 'ghost' })],
        }),
      ),
    ).toEqual([])
  })
})

describe('ranking', () => {
  it('puts rules above the computed fallback, upgrades first', () => {
    const list = rankRecommendations(
      input({
        rules: [
          rule({ relatedProductId: 'voip', relation: 'COMPLEMENT' }),
          rule({ relatedProductId: 'internet-1g', relation: 'UPGRADE' }),
        ],
        coOccurrence: [
          { productId: 'internet', relatedProductId: 'backup', customers: 9 },
        ],
        buyerCounts: new Map([['internet', 10]]),
      }),
    )
    expect(list.map((item) => item.productId)).toEqual([
      'internet-1g',
      'voip',
      'backup',
    ])
    expect(list[2].source).toBe('ALSO_BOUGHT')
  })

  it('keeps one suggestion per product, the rule over the fallback', () => {
    const list = rankRecommendations(
      input({
        rules: [rule({ relatedProductId: 'voip' })],
        coOccurrence: [
          { productId: 'internet', relatedProductId: 'voip', customers: 8 },
        ],
        buyerCounts: new Map([['internet', 10]]),
      }),
    )
    expect(list).toHaveLength(1)
    expect(list[0].source).toBe('RULE')
  })

  it('ranks the fallback by confidence', () => {
    const list = rankRecommendations(
      input({
        coOccurrence: [
          { productId: 'internet', relatedProductId: 'voip', customers: 3 },
          { productId: 'internet', relatedProductId: 'wifi', customers: 6 },
        ],
        buyerCounts: new Map([['internet', 10]]),
      }),
    )
    expect(list.map((item) => item.productId)).toEqual(['wifi', 'voip'])
    expect(list[0].reason).toContain('60%')
  })

  it('needs support and confidence for the fallback', () => {
    const list = rankRecommendations(
      input({
        coOccurrence: [
          { productId: 'internet', relatedProductId: 'voip', customers: 1 },
          { productId: 'internet', relatedProductId: 'wifi', customers: 2 },
        ],
        buyerCounts: new Map([['internet', 20]]),
      }),
    )
    expect(list).toEqual([])
  })

  it('honors the limit', () => {
    const list = rankRecommendations(
      input({
        rules: [
          rule({ relatedProductId: 'voip' }),
          rule({ relatedProductId: 'backup' }),
          rule({ relatedProductId: 'wifi' }),
        ],
        limit: 2,
      }),
    )
    expect(list).toHaveLength(2)
  })
})

describe('computeCoOccurrence', () => {
  const pairs = [
    { customerId: 'c1', productId: 'internet' },
    { customerId: 'c1', productId: 'voip' },
    { customerId: 'c2', productId: 'internet' },
    { customerId: 'c2', productId: 'voip' },
    { customerId: 'c2', productId: 'voip' },
    { customerId: 'c3', productId: 'internet' },
  ]

  it('counts the customers of each product once', () => {
    const { buyerCounts } = computeCoOccurrence(pairs)
    expect(buyerCounts.get('internet')).toBe(3)
    expect(buyerCounts.get('voip')).toBe(2)
  })

  it('counts both directions of every pair', () => {
    const { coOccurrence } = computeCoOccurrence(pairs)
    expect(coOccurrence).toEqual(
      expect.arrayContaining([
        { productId: 'internet', relatedProductId: 'voip', customers: 2 },
        { productId: 'voip', relatedProductId: 'internet', customers: 2 },
      ]),
    )
    expect(coOccurrence).toHaveLength(2)
  })

  it('feeds the ranking end to end', () => {
    const { coOccurrence, buyerCounts } = computeCoOccurrence(pairs)
    const list = rankRecommendations(
      input({
        holdings: [{ productId: 'internet', startDate: daysAgo(10) }],
        coOccurrence,
        buyerCounts,
      }),
    )
    expect(list.map((item) => item.productId)).toEqual(['voip'])
    expect(list[0].reason).toContain('67%')
  })
})
