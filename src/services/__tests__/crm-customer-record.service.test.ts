import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmCompany } from '@/src/__tests__/factories/crm-company.factory'
import { createFakeCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { createFakeCrmPerson } from '@/src/__tests__/factories/crm-person.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { crmCustomerConflict, notFound } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/workspace-module-access.repository')
vi.mock('@/src/repositories/crm-customer-record.repository')
vi.mock('@/src/repositories/crm-person.repository')
vi.mock('@/src/repositories/crm-company.repository')
vi.mock('@/src/repositories/crm-lead.repository')
vi.mock('@/src/repositories/crm-health.repository')
vi.mock('../crm-settings.service')
vi.mock('../crm-customer-winback.service')
vi.mock('@/lib/axiom/audit')
vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { auditMutation } from '@/lib/axiom/audit'
import { CrmCompanyRepository } from '@/src/repositories/crm-company.repository'
import {
  type CrmCustomerDetailRow,
  CrmCustomerRecordRepository,
} from '@/src/repositories/crm-customer-record.repository'
import { CrmHealthRepository } from '@/src/repositories/crm-health.repository'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmPersonRepository } from '@/src/repositories/crm-person.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { CrmCustomerService } from '../crm-customer.service'
import { CrmCustomerRecordService as Service } from '../crm-customer-record.service'
import { CrmSettingsService } from '../crm-settings.service'

const repo = vi.mocked(CrmCustomerRecordRepository)
const people = vi.mocked(CrmPersonRepository)
const companies = vi.mocked(CrmCompanyRepository)
const leads = vi.mocked(CrmLeadRepository)
const health = vi.mocked(CrmHealthRepository)
const settings = vi.mocked(CrmSettingsService)
const members = vi.mocked(MembershipRepository)
const access = vi.mocked(WorkspaceModuleAccessRepository)

const WS = 'ws1'
const NOW = new Date('2026-12-14T12:00:00.000Z')
const DAY = 86_400_000
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY)

function row(overrides: Partial<CrmCustomerDetailRow> = {}) {
  return {
    id: 'cu1',
    workspaceId: WS,
    personId: 'p1',
    companyId: 'c1',
    status: 'ACTIVE',
    statusReason: null,
    statusChangedAt: NOW,
    statusAuto: false,
    customerSince: NOW,
    sourceLeadId: 'l1',
    accountOwnerId: null,
    lastActivityAt: NOW,
    createdById: 'u1',
    createdAt: NOW,
    updatedAt: NOW,
    person: {
      id: 'p1',
      name: 'Jane Doe',
      emails: ['jane@acme.com'],
      phones: [],
      avatar: null,
      companyId: 'c1',
    },
    company: {
      id: 'c1',
      name: 'Acme',
      emails: [],
      phones: [],
      accountOwnerId: null,
    },
    accountOwner: null,
    contracts: [],
    sourceLead: null,
    ...overrides,
  } as CrmCustomerDetailRow
}

const lineItems = {
  wonAt: NOW,
  items: [
    {
      id: 'li1',
      productId: 'prod1',
      name: 'Plano 500MB',
      total: 120,
      billingType: 'MONTHLY' as const,
    },
  ],
}

function asRole(role: 'OWNER' | 'MEMBER' | 'VIEWER') {
  members.findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role })),
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  access.isEnabled.mockResolvedValue(ok(true))
  asRole('OWNER')
  repo.touch.mockResolvedValue(ok(undefined))
  repo.setStatus.mockResolvedValue(ok(row()))
  repo.createContractsFromLineItems.mockResolvedValue(ok(1))
  repo.listOpportunityLineItems.mockResolvedValue(ok(lineItems))
})

describe('CrmCustomerService contract', () => {
  it('exposes ensureFromLead, markInactive and markActive', () => {
    expect(typeof CrmCustomerService.ensureFromLead).toBe('function')
    expect(typeof CrmCustomerService.markInactive).toBe('function')
    expect(typeof CrmCustomerService.markActive).toBe('function')
    expect(typeof CrmCustomerService.list).toBe('function')
  })
})

describe('ensureFromLead', () => {
  const lead = createFakeCrmLead({
    id: 'l1',
    workspaceId: WS,
    name: 'Jane Doe',
    emails: ['jane@acme.com'],
    company: 'Acme',
    ownerId: 'seller',
    convertedPersonId: null,
    companyId: null,
    closedAt: daysAgo(1),
  })

  beforeEach(() => {
    leads.findById.mockResolvedValue(ok(lead))
    people.findFirstByContacts.mockResolvedValue(ok(null))
    people.create.mockResolvedValue(ok(createFakeCrmPerson({ id: 'p1' })))
    people.update.mockResolvedValue(ok(createFakeCrmPerson({ id: 'p1' })))
    companies.search.mockResolvedValue(ok([]))
    companies.create.mockResolvedValue(
      ok(createFakeCrmCompany({ id: 'c1', accountOwnerId: null })),
    )
    repo.findExisting.mockResolvedValue(ok(null))
    repo.create.mockResolvedValue(ok(row()))
  })

  it('creates the person, the company, the customer and its contracts', async () => {
    const result = expectOk(
      await Service.ensureFromLead({
        workspaceId: WS,
        leadId: 'l1',
        opportunityId: 'o1',
        actorId: 'u1',
      }),
    )

    expect(result).toEqual({ customerId: 'cu1', created: true })
    expect(people.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Jane Doe', emails: ['jane@acme.com'] }),
    )
    expect(companies.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Acme', workspaceId: WS }),
    )
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        personId: 'p1',
        companyId: 'c1',
        sourceLeadId: 'l1',
        accountOwnerId: 'seller',
        customerSince: lead.closedAt,
      }),
    )
    expect(repo.createContractsFromLineItems).toHaveBeenCalledWith([
      expect.objectContaining({
        customerId: 'cu1',
        opportunityId: 'o1',
        lineItemId: 'li1',
        productId: 'prod1',
        name: 'Plano 500MB',
        value: 120,
        billingType: 'MONTHLY',
        autoRenew: true,
      }),
    ])
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'crm_customer', action: 'create' }),
    )
  })

  it('links the new company to a person that had none', async () => {
    people.create.mockResolvedValue(
      ok(createFakeCrmPerson({ id: 'p1', companyId: null })),
    )

    await Service.ensureFromLead({ workspaceId: WS, leadId: 'l1' })

    expect(people.update).toHaveBeenCalledWith('p1', { companyId: 'c1' })
  })

  it('reuses the person already converted from the lead and the company with the same name', async () => {
    leads.findById.mockResolvedValue(ok({ ...lead, convertedPersonId: 'p9' }))
    people.findById.mockResolvedValue(
      ok(createFakeCrmPerson({ id: 'p9', companyId: null })),
    )
    companies.search.mockResolvedValue(
      ok([createFakeCrmCompany({ id: 'c9', accountOwnerId: 'acct' })]),
    )

    await Service.ensureFromLead({ workspaceId: WS, leadId: 'l1' })

    expect(people.create).not.toHaveBeenCalled()
    expect(companies.create).not.toHaveBeenCalled()
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        personId: 'p9',
        companyId: 'c9',
        accountOwnerId: 'acct',
      }),
    )
  })

  it('is idempotent: a second call finds the customer and adds nothing', async () => {
    repo.findExisting.mockResolvedValue(ok(row()))

    const result = expectOk(
      await Service.ensureFromLead({
        workspaceId: WS,
        leadId: 'l1',
        opportunityId: 'o1',
      }),
    )

    expect(result).toEqual({ customerId: 'cu1', created: false })
    expect(repo.create).not.toHaveBeenCalled()
    expect(repo.update).not.toHaveBeenCalled()
    expect(repo.touch).toHaveBeenCalledWith('cu1')
    // the repository skips line items that already became a contract
    expect(repo.createContractsFromLineItems).toHaveBeenCalledTimes(1)
  })

  it('brings an inactive customer back on a new won deal', async () => {
    repo.findExisting.mockResolvedValue(
      ok(row({ status: 'INACTIVE', statusAuto: false })),
    )

    await Service.ensureFromLead({ workspaceId: WS, leadId: 'l1' })

    expect(repo.setStatus).toHaveBeenCalledWith('cu1', {
      status: 'ACTIVE',
      statusReason: 'Novo negócio ganho',
      statusAuto: true,
    })
  })

  it('adopts the lead on a customer that had none', async () => {
    repo.findExisting.mockResolvedValue(ok(row({ sourceLeadId: null })))

    await Service.ensureFromLead({ workspaceId: WS, leadId: 'l1' })

    expect(repo.update).toHaveBeenCalledWith('cu1', { sourceLeadId: 'l1' })
  })

  it('recovers from losing a creation race', async () => {
    repo.create.mockResolvedValue(err(crmCustomerConflict()))
    repo.findExisting
      .mockResolvedValueOnce(ok(null))
      .mockResolvedValueOnce(ok(row()))

    const result = expectOk(
      await Service.ensureFromLead({ workspaceId: WS, leadId: 'l1' }),
    )

    expect(result.customerId).toBe('cu1')
    expect(result.created).toBe(false)
  })

  it('never writes to the lead', async () => {
    await Service.ensureFromLead({ workspaceId: WS, leadId: 'l1' })

    const touched = Object.entries(leads)
      .filter(([, fn]) => vi.isMockFunction(fn) && fn.mock.calls.length > 0)
      .map(([name]) => name)
    expect(touched).toEqual(['findById'])
  })

  it('skips the contracts without a deal', async () => {
    await Service.ensureFromLead({ workspaceId: WS, leadId: 'l1' })
    expect(repo.listOpportunityLineItems).not.toHaveBeenCalled()
  })

  it('propagates a missing lead', async () => {
    leads.findById.mockResolvedValue(err(notFound('CrmLead')))
    expectErr(await Service.ensureFromLead({ workspaceId: WS, leadId: 'x' }))
    expect(repo.create).not.toHaveBeenCalled()
  })
})

describe('convertLead', () => {
  it('refuses a lead that was not won', async () => {
    leads.findById.mockResolvedValue(
      ok(createFakeCrmLead({ id: 'l1', closeResult: null })),
    )
    expectErr(
      await Service.convertLead('u1', WS, { leadId: 'l1' }),
      'CRM_LEAD_STAGE_TRANSITION_INVALID',
    )
  })

  it('refuses a viewer', async () => {
    asRole('VIEWER')
    expectErr(
      await Service.convertLead('u1', WS, { leadId: 'l1' }),
      'FORBIDDEN',
    )
  })
})

describe('markInactive / markActive', () => {
  beforeEach(() => {
    repo.findById.mockResolvedValue(ok(row()))
  })

  it('records the reason of a manual inactivation', async () => {
    const dto = expectOk(
      await Service.markInactive('u1', WS, 'cu1', ' Cancelou '),
    )

    expect(dto.id).toBe('cu1')
    expect(repo.setStatus).toHaveBeenCalledWith('cu1', {
      status: 'INACTIVE',
      statusReason: 'Cancelou',
      statusAuto: false,
    })
  })

  it('requires a reason to inactivate', async () => {
    expectErr(
      await Service.markInactive('u1', WS, 'cu1', '  '),
      'VALIDATION_ERROR',
    )
    expect(repo.setStatus).not.toHaveBeenCalled()
  })

  it('reactivates and counts it as activity', async () => {
    expectOk(await Service.markActive('u1', WS, 'cu1'))
    expect(repo.setStatus).toHaveBeenCalledWith('cu1', {
      status: 'ACTIVE',
      statusReason: null,
      statusAuto: false,
    })
    expect(repo.touch).toHaveBeenCalledWith('cu1')
  })

  it('does not let a viewer change the status', async () => {
    asRole('VIEWER')
    expectErr(await Service.markInactive('u1', WS, 'cu1', 'x'), 'FORBIDDEN')
  })

  it('answers not found for another workspace customer', async () => {
    repo.findById.mockResolvedValue(err(notFound('CRM customer')))
    expectErr(await Service.markActive('u1', WS, 'zz'))
  })
})

describe('records', () => {
  it('lists the customers with the counters by status', async () => {
    repo.list.mockResolvedValue(ok([row()]))
    repo.counts.mockResolvedValue(ok({ active: 3, inactive: 2 }))

    const result = expectOk(await Service.listRecords('u1', WS, {}))

    expect(result.counts).toEqual({ all: 5, active: 3, inactive: 2 })
    expect(result.items[0]).toMatchObject({
      name: 'Jane Doe',
      status: 'ACTIVE',
    })
  })

  it('refuses to register the same person twice', async () => {
    people.findById.mockResolvedValue(ok(createFakeCrmPerson({ id: 'p1' })))
    repo.findExisting.mockResolvedValue(ok(row()))

    expectErr(
      await Service.createRecord('u1', WS, { personId: 'p1' }),
      'CRM_CUSTOMER_CONFLICT',
    )
  })

  it('defaults the account owner to the one of the company', async () => {
    companies.findById.mockResolvedValue(
      ok(createFakeCrmCompany({ id: 'c1', accountOwnerId: 'acct' })),
    )
    repo.findExisting.mockResolvedValue(ok(null))
    repo.create.mockResolvedValue(ok(row()))
    repo.findById.mockResolvedValue(ok(row()))

    expectOk(await Service.createRecord('u1', WS, { companyId: 'c1' }))

    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: 'c1', accountOwnerId: 'acct' }),
    )
  })
})

describe('contracts', () => {
  const contractRow = {
    id: 'ct1',
    workspaceId: WS,
    customerId: 'cu1',
    productId: null,
    lineItemId: null,
    opportunityId: null,
    name: 'Internet',
    value: 100,
    billingType: 'MONTHLY',
    startDate: NOW,
    endDate: null,
    renewalDate: null,
    status: 'ACTIVE',
    autoRenew: false,
    createdAt: NOW,
    updatedAt: NOW,
  } as never

  it('reactivates an inactive customer when a live contract is added', async () => {
    repo.findById.mockResolvedValue(ok(row({ status: 'INACTIVE' })))
    repo.createContract.mockResolvedValue(ok(contractRow))

    const created = expectOk(
      await Service.createContract('u1', WS, 'cu1', {
        name: 'Internet',
        value: 100,
        billingType: 'MONTHLY',
        startDate: NOW,
        status: 'ACTIVE',
        autoRenew: false,
      }),
    )

    expect(created.id).toBe('ct1')
    expect(repo.setStatus).toHaveBeenCalledWith(
      'cu1',
      expect.objectContaining({
        status: 'ACTIVE',
        statusReason: 'Contrato ativo',
      }),
    )
  })

  it('does not reactivate for a canceled contract', async () => {
    repo.findById.mockResolvedValue(ok(row({ status: 'INACTIVE' })))
    repo.createContract.mockResolvedValue(
      ok({ ...(contractRow as object), status: 'CANCELED' } as never),
    )

    expectOk(
      await Service.createContract('u1', WS, 'cu1', {
        name: 'Internet',
        value: 100,
        billingType: 'MONTHLY',
        startDate: NOW,
        status: 'CANCELED',
        autoRenew: false,
      }),
    )

    expect(repo.setStatus).not.toHaveBeenCalled()
  })

  it('answers not found for a contract of another customer', async () => {
    repo.findById.mockResolvedValue(ok(row()))
    repo.findContract.mockResolvedValue(err(notFound('CRM customer contract')))
    expectErr(await Service.updateContract('u1', WS, 'cu1', 'zz', { value: 1 }))
    expect(repo.updateContract).not.toHaveBeenCalled()
  })
})

describe('inactivityTick', () => {
  function scanRow(overrides = {}) {
    return {
      id: 'cu1',
      status: 'ACTIVE' as const,
      statusAuto: false,
      personId: 'p1',
      companyId: 'c1',
      lastActivityAt: daysAgo(200),
      contracts: [],
      ...overrides,
    }
  }

  beforeEach(() => {
    health.listCrmWorkspaceIds.mockResolvedValue(ok([WS]))
    settings.resolve.mockResolvedValue(
      ok({
        leadReopenStage: 'RECEIVED',
        proposalValidityDays: 15,
        notifyProposalExpiry: true,
        customerInactiveAfterDays: 90,
        customerWinbackEnabled: false,
        customerWinbackCampaignId: null,
      }),
    )
    repo.latestActivity.mockResolvedValue(
      ok({ byPerson: new Map(), byCompany: new Map() }),
    )
  })

  it('inactivates a customer with no live contract and no activity', async () => {
    repo.listForInactivityScan.mockResolvedValue(ok([scanRow()]))

    const tally = expectOk(await Service.inactivityTick({}, NOW))

    expect(tally).toEqual({
      workspaces: 1,
      inactivated: 1,
      reactivated: 0,
      errors: 0,
    })
    expect(repo.setStatus).toHaveBeenCalledWith('cu1', {
      status: 'INACTIVE',
      statusReason: expect.stringContaining('90 dias'),
      statusAuto: true,
    })
  })

  it('keeps the customer with a live contract', async () => {
    repo.listForInactivityScan.mockResolvedValue(
      ok([
        scanRow({
          contracts: [
            {
              name: 'Internet',
              value: 100,
              billingType: 'MONTHLY',
              status: 'ACTIVE',
              endDate: null,
              renewalDate: null,
            },
          ],
        }),
      ]),
    )

    expect(expectOk(await Service.inactivityTick({}, NOW)).inactivated).toBe(0)
    expect(repo.setStatus).not.toHaveBeenCalled()
  })

  it('keeps the customer whose company had a note or won deal recently', async () => {
    repo.listForInactivityScan.mockResolvedValue(ok([scanRow()]))
    repo.latestActivity.mockResolvedValue(
      ok({ byPerson: new Map(), byCompany: new Map([['c1', daysAgo(5)]]) }),
    )

    expect(expectOk(await Service.inactivityTick({}, NOW)).inactivated).toBe(0)
  })

  it('reactivates what it inactivated once a live contract exists, but not a manual one', async () => {
    const live = {
      name: 'Internet',
      value: 100,
      billingType: 'MONTHLY',
      status: 'ACTIVE',
      endDate: null,
      renewalDate: null,
    }
    repo.listForInactivityScan.mockResolvedValue(
      ok([
        scanRow({
          id: 'auto',
          status: 'INACTIVE',
          statusAuto: true,
          contracts: [live],
        }),
        scanRow({
          id: 'manual',
          status: 'INACTIVE',
          statusAuto: false,
          contracts: [live],
        }),
      ]),
    )

    const tally = expectOk(await Service.inactivityTick({}, NOW))

    expect(tally.reactivated).toBe(1)
    expect(repo.setStatus).toHaveBeenCalledTimes(1)
    expect(repo.setStatus).toHaveBeenCalledWith('auto', {
      status: 'ACTIVE',
      statusReason: 'Contrato ativo',
      statusAuto: true,
    })
  })

  it('uses the days configured by the workspace', async () => {
    settings.resolve.mockResolvedValue(
      ok({
        leadReopenStage: 'RECEIVED',
        proposalValidityDays: 15,
        notifyProposalExpiry: true,
        customerInactiveAfterDays: 365,
        customerWinbackEnabled: false,
        customerWinbackCampaignId: null,
      }),
    )
    repo.listForInactivityScan.mockResolvedValue(ok([scanRow()]))

    expect(expectOk(await Service.inactivityTick({}, NOW)).inactivated).toBe(0)
  })

  it('counts a failing workspace and goes on', async () => {
    health.listCrmWorkspaceIds.mockResolvedValue(ok(['bad', WS]))
    settings.resolve
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(
        ok({
          leadReopenStage: 'RECEIVED',
          proposalValidityDays: 15,
          notifyProposalExpiry: true,
          customerInactiveAfterDays: 90,
          customerWinbackEnabled: false,
          customerWinbackCampaignId: null,
        }),
      )
    repo.listForInactivityScan.mockResolvedValue(ok([scanRow()]))

    const tally = expectOk(await Service.inactivityTick({}, NOW))

    expect(tally).toMatchObject({ workspaces: 2, errors: 1, inactivated: 1 })
  })

  it('scans a single workspace when asked', async () => {
    repo.listForInactivityScan.mockResolvedValue(ok([]))
    await Service.inactivityTick({ workspaceId: 'only' }, NOW)
    expect(health.listCrmWorkspaceIds).not.toHaveBeenCalled()
    expect(repo.listForInactivityScan).toHaveBeenCalledWith('only')
  })
})
