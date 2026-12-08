import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-customer-growth.repository')
vi.mock('@/src/repositories/crm-customer-record.repository')
vi.mock('@/src/repositories/crm-product.repository')
vi.mock('@/src/repositories/crm-product-relation.repository')
vi.mock('../authz', () => ({ assertModuleMember: vi.fn() }))
vi.mock('@/src/lib/crm-customer-recommendations', () => ({
  computeCoOccurrence: vi.fn(),
  rankRecommendations: vi.fn(),
}))
vi.mock('@/src/lib/crm-customer-pricing', () => ({
  resolveBestPrice: vi.fn(),
}))

import { resolveBestPrice } from '@/src/lib/crm-customer-pricing'
import {
  computeCoOccurrence,
  rankRecommendations,
} from '@/src/lib/crm-customer-recommendations'
import { CrmCustomerGrowthRepository as Growth } from '@/src/repositories/crm-customer-growth.repository'
import { CrmCustomerRecordRepository } from '@/src/repositories/crm-customer-record.repository'
import { CrmProductRepository } from '@/src/repositories/crm-product.repository'
import { CrmProductRelationRepository } from '@/src/repositories/crm-product-relation.repository'
import { assertModuleMember } from '../authz'
import { CrmCustomerRecommendationService as Service } from '../crm-customer-recommendation.service'

const now = new Date('2026-06-01T00:00:00Z')
const dbErr = () => err(databaseError('x'))

const ranked = {
  productId: 'p2',
  name: 'B',
  relation: 'UPSELL',
  kind: 'UPSELL',
  source: 'RULE',
  basedOnProductId: 'p1',
  reason: 'r',
  note: null,
}

describe('CrmCustomerRecommendationService.listForCustomer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(assertModuleMember).mockResolvedValue(ok({} as never))
    vi.mocked(CrmCustomerRecordRepository.findById).mockResolvedValue(
      ok({ id: 'cu', companyId: 'co', personId: null }) as never,
    )
    vi.mocked(Growth.listHoldings).mockResolvedValue(
      ok([
        { endDate: null },
        { endDate: new Date('2027-01-01') },
        { endDate: new Date('2020-01-01') },
      ]) as never,
    )
    vi.mocked(CrmProductRelationRepository.listByWorkspace).mockResolvedValue(
      ok([
        {
          productId: 'p1',
          relatedProductId: 'p2',
          relation: 'UPSELL',
          minContractAgeDays: null,
          note: null,
        },
      ]) as never,
    )
    vi.mocked(Growth.listPurchasePairs).mockResolvedValue(ok([]))
    vi.mocked(Growth.listNegotiatingProductIds).mockResolvedValue(
      ok(new Set()) as never,
    )
    vi.mocked(CrmProductRepository.listByWorkspace).mockResolvedValue(
      ok([
        {
          id: 'p2',
          name: 'B',
          active: true,
          unitPrice: '50',
          currency: 'BRL',
          billingType: 'MONTHLY',
        },
      ]) as never,
    )
    vi.mocked(computeCoOccurrence).mockReturnValue({
      coOccurrence: new Map(),
      buyerCounts: new Map(),
    } as never)
    vi.mocked(rankRecommendations).mockReturnValue([ranked] as never)
    vi.mocked(Growth.listPriceEntries).mockResolvedValue(ok([]))
    vi.mocked(resolveBestPrice).mockReturnValue({
      unitPrice: 45,
      source: 'PRICE_LIST',
    } as never)
  })

  it('rejects unauthorized actors', async () => {
    vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
    expectErr(await Service.listForCustomer('u', 'w', 'cu', now), 'FORBIDDEN')
  })

  it('propagates a missing customer', async () => {
    vi.mocked(CrmCustomerRecordRepository.findById).mockResolvedValue(dbErr())
    expectErr(await Service.listForCustomer('u', 'w', 'cu', now))
  })

  it.each([
    ['listHoldings', () => Growth.listHoldings],
    ['listPurchasePairs', () => Growth.listPurchasePairs],
    ['listNegotiatingProductIds', () => Growth.listNegotiatingProductIds],
    [
      'listByWorkspace (relations)',
      () => CrmProductRelationRepository.listByWorkspace,
    ],
    ['listByWorkspace (products)', () => CrmProductRepository.listByWorkspace],
  ])('propagates a %s failure', async (_name, pick) => {
    ;(pick() as unknown as Mock).mockResolvedValue(dbErr())
    expectErr(
      await Service.listForCustomer('u', 'w', 'cu', now),
      'DATABASE_ERROR',
    )
  })

  it('returns an empty list without reading prices when nothing ranks', async () => {
    vi.mocked(rankRecommendations).mockReturnValue([])
    expect(
      expectOk(await Service.listForCustomer('u', 'w', 'cu', now)),
    ).toEqual([])
    expect(Growth.listPriceEntries).not.toHaveBeenCalled()
  })

  it('propagates a price entries failure', async () => {
    vi.mocked(Growth.listPriceEntries).mockResolvedValue(dbErr())
    expectErr(
      await Service.listForCustomer('u', 'w', 'cu', now),
      'DATABASE_ERROR',
    )
  })

  it('ranks only live holdings and prices the recommendations', async () => {
    const list = expectOk(await Service.listForCustomer('u', 'w', 'cu', now))
    expect(
      vi.mocked(rankRecommendations).mock.calls[0][0].holdings,
    ).toHaveLength(2)
    expect(list).toEqual([
      {
        productId: 'p2',
        name: 'B',
        relation: 'UPSELL',
        kind: 'UPSELL',
        source: 'RULE',
        basedOnProductId: 'p1',
        reason: 'r',
        note: null,
        unitPrice: 45,
        billingType: 'MONTHLY',
        priceSource: 'PRICE_LIST',
      },
    ])
    expect(resolveBestPrice).toHaveBeenCalledWith(
      { id: 'p2', unitPrice: 50, currency: 'BRL' },
      [],
      now,
    )
  })

  it('skips ranked products missing from the catalog', async () => {
    vi.mocked(rankRecommendations).mockReturnValue([
      { ...ranked, productId: 'gone' },
    ] as never)
    expect(
      expectOk(await Service.listForCustomer('u', 'w', 'cu', now)),
    ).toEqual([])
  })

  it('defaults now to the current time', async () => {
    expectOk(await Service.listForCustomer('u', 'w', 'cu'))
    expect(rankRecommendations).toHaveBeenCalled()
  })
})
