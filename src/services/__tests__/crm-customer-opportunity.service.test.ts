import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmOpportunity } from '@/src/__tests__/factories/crm-opportunity.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { notFound } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/services/crm-linked-records', () => ({
  assertLinkedRecords: vi.fn(async () => ({ ok: true, value: true })),
}))
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/workspace-module-access.repository')
vi.mock('@/src/repositories/crm-customer-growth.repository')
vi.mock('@/src/repositories/crm-customer-record.repository')
vi.mock('@/src/repositories/crm-product.repository')
vi.mock('../crm-opportunity.service', () => ({
  CrmOpportunityService: { create: vi.fn() },
}))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))

import { CrmCustomerGrowthRepository } from '@/src/repositories/crm-customer-growth.repository'
import { CrmCustomerRecordRepository } from '@/src/repositories/crm-customer-record.repository'
import { CrmProductRepository } from '@/src/repositories/crm-product.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { CrmCustomerOpportunityService as Service } from '../crm-customer-opportunity.service'
import { CrmOpportunityService } from '../crm-opportunity.service'

const growth = vi.mocked(CrmCustomerGrowthRepository)
const records = vi.mocked(CrmCustomerRecordRepository)
const products = vi.mocked(CrmProductRepository)
const opportunities = vi.mocked(CrmOpportunityService)
const members = vi.mocked(MembershipRepository)
const access = vi.mocked(WorkspaceModuleAccessRepository)

const WS = 'ws1'
const NOW = new Date('2026-12-21T12:00:00.000Z')
const DUE = new Date('2027-01-15T12:00:00.000Z')

const customer = {
  id: 'cu1',
  personId: 'p1',
  companyId: 'c1',
  accountOwnerId: 'seller',
  person: { name: 'Jane Doe' },
  company: { name: 'Acme', accountOwnerId: 'company-owner' },
} as never

const contract = {
  id: 'ct1',
  productId: 'prod1',
  status: 'ACTIVE',
  value: 1200,
  billingType: 'YEARLY',
  startDate: new Date('2026-01-15T12:00:00.000Z'),
  endDate: DUE,
  renewalDate: DUE,
} as never

function asRole(role: 'OWNER' | 'VIEWER') {
  members.findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role })),
  )
}

const lastCreate = () => opportunities.create.mock.calls.at(-1)?.[2]

beforeEach(() => {
  vi.resetAllMocks()
  access.isEnabled.mockResolvedValue(ok(true))
  asRole('OWNER')
  records.findById.mockResolvedValue(ok(customer))
  records.listContracts.mockResolvedValue(ok([contract]))
  records.updateContract.mockResolvedValue(ok({} as never))
  growth.findRenewalOpportunity.mockResolvedValue(ok(null))
  growth.findOpenByCustomerKindProduct.mockResolvedValue(ok(null))
  growth.listPriceEntries.mockResolvedValue(ok([]))
  products.findById.mockResolvedValue(
    ok({
      id: 'prod2',
      name: 'Backup',
      unitPrice: 90,
      currency: 'BRL',
    } as never),
  )
  opportunities.create.mockResolvedValue(
    ok(createFakeCrmOpportunity({ id: 'op1' }) as never),
  )
})

describe('createForCustomer', () => {
  it.each(['NEW_BUSINESS', 'UPSELL', 'CROSS_SELL'] as const)(
    'opens a %s deal prefilled from the customer',
    async (kind) => {
      expectOk(
        await Service.createForCustomer(
          'u1',
          WS,
          'cu1',
          { kind, productId: 'prod2' },
          NOW,
        ),
      )
      expect(lastCreate()).toMatchObject({
        kind,
        customerId: 'cu1',
        companyId: 'c1',
        pointOfContactId: 'p1',
        ownerId: 'seller',
        productId: 'prod2',
        lineItems: [{ productId: 'prod2', quantity: 1, unitPrice: 90 }],
      })
      expect(lastCreate()?.renewalContractId).toBeUndefined()
    },
  )

  it('falls back to the company account owner', async () => {
    records.findById.mockResolvedValue(
      ok({ ...(customer as object), accountOwnerId: null } as never),
    )
    await Service.createForCustomer(
      'u1',
      WS,
      'cu1',
      { kind: 'UPSELL', productId: 'prod2' },
      NOW,
    )
    expect(lastCreate()?.ownerId).toBe('company-owner')
  })

  it('lets an explicit owner and price win', async () => {
    await Service.createForCustomer(
      'u1',
      WS,
      'cu1',
      { kind: 'UPSELL', productId: 'prod2', ownerId: 'other', unitPrice: 70 },
      NOW,
    )
    expect(lastCreate()).toMatchObject({
      ownerId: 'other',
      lineItems: [expect.objectContaining({ unitPrice: 70 })],
    })
  })

  it('needs a product for upsell and cross-sell, not for new business', async () => {
    expectErr(
      await Service.createForCustomer('u1', WS, 'cu1', { kind: 'UPSELL' }, NOW),
      'VALIDATION_ERROR',
    )
    expectOk(
      await Service.createForCustomer(
        'u1',
        WS,
        'cu1',
        { kind: 'NEW_BUSINESS' },
        NOW,
      ),
    )
  })

  it('refuses a second open deal of the same kind and product only', async () => {
    growth.findOpenByCustomerKindProduct.mockResolvedValue(
      ok({ id: 'existing' } as never),
    )
    expectErr(
      await Service.createForCustomer(
        'u1',
        WS,
        'cu1',
        { kind: 'UPSELL', productId: 'prod2' },
        NOW,
      ),
      'CRM_OPPORTUNITY_DUPLICATE_PRODUCT',
    )
    expect(growth.findOpenByCustomerKindProduct).toHaveBeenCalledWith(
      WS,
      'cu1',
      'UPSELL',
      'prod2',
    )
    expect(opportunities.create).not.toHaveBeenCalled()
  })

  it('uses the price-list price over the catalog price', async () => {
    growth.listPriceEntries.mockResolvedValue(
      ok([
        {
          priceListId: 'l1',
          productId: 'prod2',
          price: 75,
          currency: 'BRL',
          validFrom: null,
          validUntil: null,
          listValidFrom: null,
          listValidUntil: null,
          listActive: true,
        },
      ] as never),
    )
    await Service.createForCustomer(
      'u1',
      WS,
      'cu1',
      { kind: 'CROSS_SELL', productId: 'prod2' },
      NOW,
    )
    expect(lastCreate()?.lineItems?.[0].unitPrice).toBe(75)
  })
})

describe('createForCustomer: RENEWAL', () => {
  it('ties the deal to the nearest contract term and marks it in negotiation', async () => {
    expectOk(
      await Service.createForCustomer(
        'u1',
        WS,
        'cu1',
        { kind: 'RENEWAL' },
        NOW,
      ),
    )
    expect(lastCreate()).toMatchObject({
      kind: 'RENEWAL',
      renewalContractId: 'ct1',
      renewalTermEnd: DUE,
      productId: 'prod1',
    })
    expect(records.updateContract).toHaveBeenCalledWith('ct1', {
      renewalStatus: 'IN_NEGOTIATION',
    })
  })

  it('refuses a contract that already has a renewal for this term', async () => {
    growth.findRenewalOpportunity.mockResolvedValue(
      ok({ id: 'existing' } as never),
    )
    expectErr(
      await Service.createForCustomer(
        'u1',
        WS,
        'cu1',
        { kind: 'RENEWAL' },
        NOW,
      ),
      'CRM_OPPORTUNITY_DUPLICATE_PRODUCT',
    )
    expect(records.updateContract).not.toHaveBeenCalled()
  })

  it('refuses a customer with nothing to renew', async () => {
    records.listContracts.mockResolvedValue(ok([]))
    expectErr(
      await Service.createForCustomer(
        'u1',
        WS,
        'cu1',
        { kind: 'RENEWAL' },
        NOW,
      ),
      'VALIDATION_ERROR',
    )
  })

  it('does not touch the contract when the deal could not be created', async () => {
    opportunities.create.mockResolvedValue(err(notFound('CrmPipeline')))
    expectErr(
      await Service.createForCustomer(
        'u1',
        WS,
        'cu1',
        { kind: 'RENEWAL' },
        NOW,
      ),
      'RESOURCE_NOT_FOUND',
    )
    expect(records.updateContract).not.toHaveBeenCalled()
  })
})

describe('permissions', () => {
  it('needs create permission to open a deal', async () => {
    asRole('VIEWER')
    expectErr(
      await Service.createForCustomer(
        'u1',
        WS,
        'cu1',
        { kind: 'UPSELL', productId: 'prod2' },
        NOW,
      ),
      'FORBIDDEN',
    )
    expect(opportunities.create).not.toHaveBeenCalled()
  })

  it('lets a viewer list but not a stranger customer', async () => {
    asRole('VIEWER')
    growth.listOpportunities.mockResolvedValue(ok([]))
    expectOk(await Service.listForCustomer('u1', WS, 'cu1'))
    records.findById.mockResolvedValue(err(notFound('CrmCustomer')))
    expectErr(
      await Service.listForCustomer('u1', WS, 'ghost'),
      'RESOURCE_NOT_FOUND',
    )
  })
})
