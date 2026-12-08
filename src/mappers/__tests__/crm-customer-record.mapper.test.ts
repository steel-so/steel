import { describe, expect, it } from 'vitest'
import {
  toContractLike,
  toCrmCustomerContractDTO,
  toCrmCustomerDetailDTO,
  toCrmCustomerRecordDTO,
} from '../crm-customer-record.mapper'

const date = new Date('2026-01-02T03:04:05.000Z')
const iso = date.toISOString()
const now = new Date('2026-01-10T00:00:00Z')

const contract = (over: Record<string, unknown> = {}) =>
  ({
    id: 'c1',
    customerId: 'cu1',
    productId: 'p1',
    opportunityId: null,
    name: 'Plano',
    value: '120',
    billingType: 'YEARLY',
    startDate: date,
    endDate: new Date('2099-12-31T00:00:00Z'),
    renewalDate: null,
    status: 'ACTIVE',
    autoRenew: false,
    renewalStatus: 'PENDING',
    churnReason: null,
    renewalResolvedAt: null,
    createdAt: date,
    updatedAt: date,
    ...over,
  }) as never

const customer = (over: Record<string, unknown> = {}) =>
  ({
    id: 'cu1',
    personId: 'pe1',
    companyId: null,
    person: { name: 'Ana', emails: ['a@b.c'], phones: ['11'], avatar: 'av' },
    company: null,
    status: 'ACTIVE',
    statusReason: null,
    statusChangedAt: date,
    statusAuto: true,
    customerSince: date,
    sourceLeadId: null,
    sourceLead: null,
    accountOwnerId: 'own',
    accountOwner: { name: 'Dono' },
    contracts: [contract()],
    lastActivityAt: date,
    createdAt: date,
    updatedAt: date,
    ...over,
  }) as never

describe('toContractLike', () => {
  it('converts the value to a number', () => {
    expect(toContractLike(contract())).toMatchObject({
      name: 'Plano',
      value: 120,
      billingType: 'YEARLY',
    })
  })
})

describe('toCrmCustomerContractDTO', () => {
  it('uses the end date as due date when there is no renewal date', () => {
    const dto = toCrmCustomerContractDTO(contract())
    expect(dto.dueAt).toBe('2099-12-31T00:00:00.000Z')
    expect(dto.renewalDate).toBeNull()
    expect(dto.renewalResolvedAt).toBeNull()
  })

  it('prefers the renewal date and keeps null end', () => {
    const renewal = new Date('2026-06-01T00:00:00Z')
    const dto = toCrmCustomerContractDTO(
      contract({
        renewalDate: renewal,
        renewalResolvedAt: date,
        endDate: null,
      }),
    )
    expect(dto.dueAt).toBe(renewal.toISOString())
    expect(dto.endDate).toBeNull()
    expect(dto.renewalResolvedAt).toBe(iso)
  })
})

describe('toCrmCustomerRecordDTO', () => {
  it('maps a person customer with the contracts summary', () => {
    const dto = toCrmCustomerRecordDTO(customer(), now)
    expect(dto).toMatchObject({
      name: 'Ana',
      email: 'a@b.c',
      phone: '11',
      avatar: 'av',
      companyName: null,
      accountOwnerId: 'own',
      accountOwnerName: 'Dono',
      activeContracts: 1,
      mrr: 10,
      totalValue: 120,
      nextDueAt: '2099-12-31T00:00:00.000Z',
    })
  })

  it('falls back to company data and its owner', () => {
    const dto = toCrmCustomerRecordDTO(
      customer({
        person: null,
        accountOwnerId: null,
        accountOwner: null,
        contracts: [],
        company: {
          name: 'Acme',
          emails: ['c@acme.com'],
          phones: ['22'],
          accountOwnerId: 'cown',
        },
      }),
      now,
    )
    expect(dto).toMatchObject({
      name: 'Acme',
      email: 'c@acme.com',
      phone: '22',
      avatar: null,
      companyName: 'Acme',
      accountOwnerId: 'cown',
      accountOwnerName: null,
      nextDueAt: null,
    })
  })

  it('defaults the name and the contact data', () => {
    const dto = toCrmCustomerRecordDTO(
      customer({ person: null, company: null, accountOwnerId: null }),
      now,
    )
    expect(dto.name).toBe('Cliente')
    expect(dto.email).toBeNull()
    expect(dto.phone).toBeNull()
    expect(dto.accountOwnerId).toBeNull()
  })

  it('uses the current date by default', () => {
    expect(toCrmCustomerRecordDTO(customer()).activeContracts).toBe(1)
  })
})

describe('toCrmCustomerDetailDTO', () => {
  it('adds contracts and no source lead', () => {
    const dto = toCrmCustomerDetailDTO(customer(), now)
    expect(dto.contracts).toHaveLength(1)
    expect(dto.sourceLead).toBeNull()
  })

  it('maps the source lead', () => {
    const dto = toCrmCustomerDetailDTO(
      customer({
        sourceLead: {
          id: 'l1',
          name: 'Lead',
          stage: 'WON',
          closeResult: 'WON',
          closedAt: date,
        },
      }),
      now,
    )
    expect(dto.sourceLead).toEqual({
      id: 'l1',
      name: 'Lead',
      stage: 'WON',
      closeResult: 'WON',
      closedAt: iso,
    })
    expect(
      toCrmCustomerDetailDTO(
        customer({
          sourceLead: {
            id: 'l',
            name: 'n',
            stage: 's',
            closeResult: null,
            closedAt: null,
          },
        }),
      ).sourceLead?.closedAt,
    ).toBeNull()
  })
})
