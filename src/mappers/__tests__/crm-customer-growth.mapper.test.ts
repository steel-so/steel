import { describe, expect, it } from 'vitest'
import {
  renewalCustomerName,
  renewalOwner,
  toCrmCustomerOpportunitiesDTO,
  toCrmCustomerOpportunityDTO,
  toCrmRenewalRowDTO,
} from '../crm-customer-growth.mapper'

const date = new Date('2026-01-02T03:04:05.000Z')
const iso = date.toISOString()

const opp = (over: Record<string, unknown> = {}) =>
  ({
    id: 'o1',
    name: 'Deal',
    kind: 'NEW',
    amount: '100.10',
    productId: 'p1',
    product: { name: 'Plano' },
    stageId: 's1',
    stage: { name: 'Aberto', category: 'OPEN' },
    ownerId: 'u1',
    owner: { name: 'Ana' },
    closeDate: date,
    wonAt: date,
    createdAt: date,
    ...over,
  }) as never

describe('toCrmCustomerOpportunityDTO', () => {
  it('maps a full row', () => {
    expect(toCrmCustomerOpportunityDTO(opp())).toMatchObject({
      amount: 100.1,
      productName: 'Plano',
      stageCategory: 'OPEN',
      ownerName: 'Ana',
      closeDate: iso,
      wonAt: iso,
    })
  })

  it('maps nulls', () => {
    expect(
      toCrmCustomerOpportunityDTO(
        opp({
          amount: null,
          product: null,
          owner: null,
          closeDate: null,
          wonAt: null,
        }),
      ),
    ).toMatchObject({
      amount: null,
      productName: null,
      ownerName: null,
      closeDate: null,
      wonAt: null,
    })
  })
})

describe('toCrmCustomerOpportunitiesDTO', () => {
  it('totals by stage category', () => {
    const dto = toCrmCustomerOpportunitiesDTO([
      opp({ amount: '10.005' }),
      opp({ amount: '5' }),
      opp({ amount: null }),
      opp({ stage: { name: 'Ganho', category: 'WON' }, amount: '200' }),
      opp({ stage: { name: 'Perdido', category: 'LOST' }, amount: '7' }),
    ])
    expect(dto.items).toHaveLength(5)
    expect(dto.totals).toEqual({
      count: 5,
      openValue: 15.01,
      wonValue: 200,
      lostValue: 7,
    })
  })

  it('handles an empty list', () => {
    expect(toCrmCustomerOpportunitiesDTO([]).totals).toEqual({
      count: 0,
      openValue: 0,
      wonValue: 0,
      lostValue: 0,
    })
  })
})

const contract = (
  customer: Record<string, unknown>,
  over: Record<string, unknown> = {},
) =>
  ({
    id: 'c1',
    customerId: 'cu1',
    name: 'Contrato',
    productId: 'p1',
    value: '300',
    billingType: 'YEARLY',
    endDate: new Date('2026-02-11T00:00:00Z'),
    renewalDate: null,
    autoRenew: true,
    status: 'ACTIVE',
    renewalStatus: 'PENDING',
    churnReason: null,
    renewalOpportunities: [],
    customer,
    ...over,
  }) as never

describe('renewalOwner', () => {
  it('prefers the customer account owner', () => {
    expect(
      renewalOwner(
        contract({
          accountOwnerId: 'a',
          accountOwner: { name: 'A' },
          company: { accountOwnerId: 'b', accountOwner: { name: 'B' } },
        }),
      ),
    ).toEqual({ id: 'a', name: 'A' })
  })

  it('falls back to the company owner', () => {
    expect(
      renewalOwner(
        contract({
          accountOwnerId: null,
          accountOwner: null,
          company: { accountOwnerId: 'b', accountOwner: { name: 'B' } },
        }),
      ),
    ).toEqual({ id: 'b', name: 'B' })
  })

  it('has no owner at all', () => {
    expect(
      renewalOwner(
        contract({ accountOwnerId: null, accountOwner: null, company: null }),
      ),
    ).toEqual({ id: null, name: null })
  })
})

describe('renewalCustomerName', () => {
  it('prefers the person, then the company, then a default', () => {
    expect(
      renewalCustomerName(
        contract({ person: { name: 'Pessoa' }, company: { name: 'Empresa' } }),
      ),
    ).toBe('Pessoa')
    expect(
      renewalCustomerName(
        contract({ person: null, company: { name: 'Empresa' } }),
      ),
    ).toBe('Empresa')
    expect(renewalCustomerName(contract({ person: null, company: null }))).toBe(
      'Cliente',
    )
  })
})

describe('toCrmRenewalRowDTO', () => {
  const now = new Date('2026-01-12T00:00:00Z')
  const customer = {
    accountOwnerId: 'a',
    accountOwner: { name: 'A' },
    person: { name: 'Pessoa' },
    company: null,
  }

  it('returns null when the contract has no due date', () => {
    expect(
      toCrmRenewalRowDTO(contract(customer, { endDate: null }), now),
    ).toBeNull()
  })

  it('maps the renewals board row', () => {
    const row = toCrmRenewalRowDTO(
      contract(customer, { renewalOpportunities: [{ id: 'op1' }] }),
      now,
    )
    expect(row).toMatchObject({
      contractId: 'c1',
      customerName: 'Pessoa',
      value: 300,
      dueAt: '2026-02-11T00:00:00.000Z',
      daysUntilDue: 30,
      bucket: 'D0_30',
      ownerId: 'a',
      opportunityId: 'op1',
    })
  })

  it('has no opportunity when none exists', () => {
    expect(
      toCrmRenewalRowDTO(contract(customer), now)?.opportunityId,
    ).toBeNull()
  })
})
