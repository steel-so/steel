import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmOpportunity } from '@/src/__tests__/factories/crm-opportunity.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, notFound } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-customer-record.repository')
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { logger } from '@/lib/axiom/logger'
import { CrmCustomerRecordRepository } from '@/src/repositories/crm-customer-record.repository'
import { CrmCustomerGrowthHooks } from '../crm-customer-growth-hooks.service'

const repo = vi.mocked(CrmCustomerRecordRepository)

const WS = 'ws1'
const NOW = new Date('2026-12-21T12:00:00.000Z')
const TERM_END = new Date('2027-01-10T12:00:00.000Z')

function customer(status: 'ACTIVE' | 'INACTIVE' = 'ACTIVE') {
  return { id: 'cu1', status } as never
}

function contract(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ct1',
    customerId: 'cu1',
    productId: 'prod1',
    billingType: 'YEARLY',
    status: 'ACTIVE',
    renewalStatus: 'IN_NEGOTIATION',
    startDate: new Date('2026-01-10T12:00:00.000Z'),
    endDate: TERM_END,
    renewalDate: TERM_END,
    value: 1200,
    ...overrides,
  } as never
}

function deal(overrides: Record<string, unknown> = {}) {
  return createFakeCrmOpportunity({
    id: 'op1',
    workspaceId: WS,
    kind: 'RENEWAL',
    customerId: 'cu1',
    renewalContractId: 'ct1',
    renewalTermEnd: TERM_END,
    wonAt: NOW,
    ...overrides,
  } as never)
}

function change(
  after: ReturnType<typeof deal>,
  overrides: Record<string, unknown> = {},
) {
  return {
    workspaceId: WS,
    before: { ...after, wonAt: null, lossReason: null },
    after,
    won: true,
    lost: false,
    actorId: 'u1',
    ...overrides,
  } as Parameters<typeof CrmCustomerGrowthHooks.onOpportunityStageChange>[0]
}

beforeEach(() => {
  vi.clearAllMocks()
  repo.findById.mockResolvedValue(ok(customer()))
  repo.findContract.mockResolvedValue(ok(contract()))
  repo.updateContract.mockImplementation(async (id, data) =>
    ok({ id, ...(data as object) } as never),
  )
  repo.listOpportunityLineItems.mockResolvedValue(ok({ wonAt: NOW, items: [] }))
  repo.createContractsFromLineItems.mockResolvedValue(ok(0))
  repo.touch.mockResolvedValue(ok(undefined))
  repo.setStatus.mockResolvedValue(ok({} as never))
})

describe('won RENEWAL', () => {
  it('extends the contract by one billing period and marks it renewed', async () => {
    await CrmCustomerGrowthHooks.onOpportunityStageChange(change(deal()), NOW)

    expect(repo.findContract).toHaveBeenCalledWith('ct1', 'cu1', WS)
    expect(repo.updateContract).toHaveBeenCalledTimes(1)
    const [id, data] = repo.updateContract.mock.calls[0]
    expect(id).toBe('ct1')
    expect(data).toMatchObject({
      status: 'ACTIVE',
      renewalStatus: 'RENEWED',
      churnReason: null,
    })
    expect((data.endDate as Date).toISOString()).toBe(
      '2028-01-10T12:00:00.000Z',
    )
    expect((data.renewalDate as Date).toISOString()).toBe(
      '2028-01-10T12:00:00.000Z',
    )
    expect((data.renewalResolvedAt as Date).toISOString()).toBe(
      NOW.toISOString(),
    )
    expect(repo.touch).toHaveBeenCalledWith('cu1')
  })

  it('extends a monthly contract by one month', async () => {
    repo.findContract.mockResolvedValue(
      ok(
        contract({
          billingType: 'MONTHLY',
          endDate: new Date('2027-01-05T12:00:00.000Z'),
          renewalDate: null,
        }),
      ),
    )
    await CrmCustomerGrowthHooks.onOpportunityStageChange(change(deal()), NOW)
    const data = repo.updateContract.mock.calls[0][1]
    expect((data.endDate as Date).toISOString()).toBe(
      '2027-02-05T12:00:00.000Z',
    )
    expect(data.renewalDate).toBeNull()
  })

  it('revives a contract that had expired while it was negotiated', async () => {
    repo.findContract.mockResolvedValue(
      ok(contract({ status: 'EXPIRED', endDate: TERM_END })),
    )
    await CrmCustomerGrowthHooks.onOpportunityStageChange(change(deal()), NOW)
    expect(repo.updateContract.mock.calls[0][1]).toMatchObject({
      status: 'ACTIVE',
    })
  })

  it('takes the new price from the line item of the same product', async () => {
    repo.listOpportunityLineItems.mockResolvedValue(
      ok({
        wonAt: NOW,
        items: [
          {
            id: 'li1',
            productId: 'prod1',
            name: 'Plano',
            total: 1500,
            billingType: 'YEARLY',
          },
        ],
      }),
    )
    await CrmCustomerGrowthHooks.onOpportunityStageChange(change(deal()), NOW)
    expect(repo.updateContract.mock.calls[0][1]).toMatchObject({ value: 1500 })
  })

  it('does not extend twice when the term was already renewed', async () => {
    repo.findContract.mockResolvedValue(
      ok(
        contract({
          endDate: new Date('2028-01-10T12:00:00.000Z'),
          renewalDate: new Date('2028-01-10T12:00:00.000Z'),
        }),
      ),
    )
    await CrmCustomerGrowthHooks.onOpportunityStageChange(change(deal()), NOW)
    expect(repo.updateContract).not.toHaveBeenCalled()
  })

  it('brings an inactive customer back', async () => {
    repo.findById.mockResolvedValue(ok(customer('INACTIVE')))
    await CrmCustomerGrowthHooks.onOpportunityStageChange(change(deal()), NOW)
    expect(repo.setStatus).toHaveBeenCalledWith('cu1', {
      status: 'ACTIVE',
      statusReason: 'Novo negócio ganho',
      statusAuto: true,
    })
    expect(repo.touch).not.toHaveBeenCalled()
  })

  it('does nothing to contracts when the deal has no contract', async () => {
    await CrmCustomerGrowthHooks.onOpportunityStageChange(
      change(deal({ renewalContractId: null })),
      NOW,
    )
    expect(repo.updateContract).not.toHaveBeenCalled()
  })
})

describe('won UPSELL / CROSS_SELL', () => {
  const items = [
    {
      id: 'li1',
      productId: 'prod2',
      name: 'Backup',
      total: 90,
      billingType: 'MONTHLY' as const,
    },
    {
      id: 'li2',
      productId: 'prod3',
      name: 'Instalação',
      total: 300,
      billingType: 'ONE_TIME' as const,
    },
  ]

  it.each(['UPSELL', 'CROSS_SELL'] as const)(
    'creates one contract per line item of a won %s',
    async (kind) => {
      repo.listOpportunityLineItems.mockResolvedValue(
        ok({ wonAt: NOW, items }),
      )
      repo.createContractsFromLineItems.mockResolvedValue(ok(2))

      await CrmCustomerGrowthHooks.onOpportunityStageChange(
        change(
          deal({ kind, renewalContractId: null, renewalTermEnd: null }),
        ),
        NOW,
      )

      expect(repo.updateContract).not.toHaveBeenCalled()
      const [rows] = repo.createContractsFromLineItems.mock.calls[0]
      expect(rows).toHaveLength(2)
      expect(rows[0]).toMatchObject({
        workspaceId: WS,
        customerId: 'cu1',
        opportunityId: 'op1',
        lineItemId: 'li1',
        productId: 'prod2',
        name: 'Backup',
        value: 90,
        billingType: 'MONTHLY',
        autoRenew: true,
      })
      expect(rows[0].renewalDate).toBeInstanceOf(Date)
      expect(rows[1]).toMatchObject({
        lineItemId: 'li2',
        billingType: 'ONE_TIME',
        renewalDate: null,
        autoRenew: false,
      })
      expect(repo.touch).toHaveBeenCalledWith('cu1')
    },
  )
})

describe('lost RENEWAL', () => {
  const lostDeal = () =>
    deal({
      wonAt: null,
      lossReason: 'PRICE',
      lossDetail: 'Achou caro',
    })

  it('closes the renewal as not renewed with the loss reason', async () => {
    await CrmCustomerGrowthHooks.onOpportunityStageChange(
      change(lostDeal(), { won: false, lost: true }),
      NOW,
    )
    expect(repo.updateContract).toHaveBeenCalledWith('ct1', {
      renewalStatus: 'NOT_RENEWED',
      churnReason: 'Preço: Achou caro',
      renewalResolvedAt: NOW,
    })
    expect(repo.touch).not.toHaveBeenCalled()
  })

  it('leaves a renewal already decided alone', async () => {
    repo.findContract.mockResolvedValue(
      ok(contract({ renewalStatus: 'RENEWED' })),
    )
    await CrmCustomerGrowthHooks.onOpportunityStageChange(
      change(lostDeal(), { won: false, lost: true }),
      NOW,
    )
    expect(repo.updateContract).not.toHaveBeenCalled()
  })

  it('does not touch contracts when an expansion deal is lost', async () => {
    await CrmCustomerGrowthHooks.onOpportunityStageChange(
      change(
        deal({ kind: 'UPSELL', wonAt: null, lossReason: 'PRICE' }),
        { won: false, lost: true },
      ),
      NOW,
    )
    expect(repo.findById).not.toHaveBeenCalled()
    expect(repo.updateContract).not.toHaveBeenCalled()
  })
})

describe('guards', () => {
  it('ignores deals that do not belong to a customer', async () => {
    await CrmCustomerGrowthHooks.onOpportunityStageChange(
      change(deal({ customerId: null })),
      NOW,
    )
    expect(repo.findById).not.toHaveBeenCalled()
  })

  it('ignores a deal that was already won before this change', async () => {
    const after = deal()
    await CrmCustomerGrowthHooks.onOpportunityStageChange(
      change(after, { before: after }),
      NOW,
    )
    expect(repo.findById).not.toHaveBeenCalled()
  })

  it('never fails the stage change when the customer cannot be read', async () => {
    repo.findById.mockResolvedValue(err(notFound('CrmCustomer')))
    await expect(
      CrmCustomerGrowthHooks.onOpportunityStageChange(change(deal()), NOW),
    ).resolves.toBeUndefined()
    expect(logger.warn).toHaveBeenCalledWith(
      'crm.customer_growth.hook_failed',
      expect.objectContaining({ opportunityId: 'op1' }),
    )
  })

  it('never fails the stage change when the database throws', async () => {
    repo.findById.mockRejectedValue(new Error('boom'))
    await expect(
      CrmCustomerGrowthHooks.onOpportunityStageChange(change(deal()), NOW),
    ).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalled()
  })

  it('surfaces a write failure only in the log', async () => {
    repo.updateContract.mockResolvedValue(err(databaseError('down')))
    await expect(
      CrmCustomerGrowthHooks.onOpportunityStageChange(change(deal()), NOW),
    ).resolves.toBeUndefined()
    expect(logger.warn).toHaveBeenCalled()
  })
})

describe('validateLink', () => {
  it('accepts a deal without a customer', async () => {
    expectOk(await CrmCustomerGrowthHooks.validateLink(WS, {}))
    expect(repo.findById).not.toHaveBeenCalled()
  })

  it('checks the customer and the contract against the workspace', async () => {
    expectOk(
      await CrmCustomerGrowthHooks.validateLink(WS, {
        customerId: 'cu1',
        renewalContractId: 'ct1',
      }),
    )
    expect(repo.findById).toHaveBeenCalledWith('cu1', WS)
    expect(repo.findContract).toHaveBeenCalledWith('ct1', 'cu1', WS)
  })

  it('refuses a customer of another workspace', async () => {
    repo.findById.mockResolvedValue(err(notFound('CrmCustomer')))
    expectErr(
      await CrmCustomerGrowthHooks.validateLink(WS, { customerId: 'foreign' }),
      'RESOURCE_NOT_FOUND',
    )
  })

  it('refuses a contract of another customer', async () => {
    repo.findContract.mockResolvedValue(
      err(notFound('CrmCustomerContract')),
    )
    expectErr(
      await CrmCustomerGrowthHooks.validateLink(WS, {
        customerId: 'cu1',
        renewalContractId: 'other',
      }),
      'RESOURCE_NOT_FOUND',
    )
  })
})
