import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmOpportunity } from '@/src/__tests__/factories/crm-opportunity.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, notFound } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/workspace-module-access.repository')
vi.mock('@/src/repositories/crm-customer-growth.repository')
vi.mock('@/src/repositories/crm-customer-record.repository')
vi.mock('@/src/repositories/crm-health.repository')
vi.mock('@/src/repositories/crm-opportunity.repository')
vi.mock('@/src/repositories/crm-retention.repository')
vi.mock('@/src/repositories/crm-task.repository')
vi.mock('../crm-settings.service')
vi.mock('../crm-pipeline.service')
vi.mock('../crm-notifications')
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { CrmCustomerGrowthRepository } from '@/src/repositories/crm-customer-growth.repository'
import { CrmCustomerRecordRepository } from '@/src/repositories/crm-customer-record.repository'
import { CrmHealthRepository } from '@/src/repositories/crm-health.repository'
import {
  CrmOpportunityLineItemRepository,
  CrmOpportunityRepository,
} from '@/src/repositories/crm-opportunity.repository'
import { CrmRetentionRepository } from '@/src/repositories/crm-retention.repository'
import { CrmTaskRepository } from '@/src/repositories/crm-task.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { notifyCrmCustomerRenewal } from '../crm-notifications'
import { CrmPipelineService } from '../crm-pipeline.service'
import { CrmSettingsService } from '../crm-settings.service'
import { CrmCustomerRenewalService as Service } from '../crm-customer-renewal.service'

const growth = vi.mocked(CrmCustomerGrowthRepository)
const records = vi.mocked(CrmCustomerRecordRepository)
const health = vi.mocked(CrmHealthRepository)
const opportunities = vi.mocked(CrmOpportunityRepository)
const lineItems = vi.mocked(CrmOpportunityLineItemRepository)
const retention = vi.mocked(CrmRetentionRepository)
const tasks = vi.mocked(CrmTaskRepository)
const settings = vi.mocked(CrmSettingsService)
const pipelines = vi.mocked(CrmPipelineService)
const notify = vi.mocked(notifyCrmCustomerRenewal)
const members = vi.mocked(MembershipRepository)
const moduleAccess = vi.mocked(WorkspaceModuleAccessRepository)

const WS = 'ws1'
const NOW = new Date('2026-12-21T12:00:00.000Z')
const day = (offset: number) => new Date(NOW.getTime() + offset * 86_400_000)

function row(overrides: Record<string, unknown> = {}) {
  const due = (overrides.renewalDate as Date | undefined) ?? day(45)
  return {
    id: 'ct1',
    workspaceId: WS,
    customerId: 'cu1',
    productId: 'prod1',
    name: 'Plano Anual',
    value: 1200,
    billingType: 'YEARLY',
    startDate: day(-320),
    endDate: null,
    renewalDate: due,
    status: 'ACTIVE',
    autoRenew: false,
    renewalStatus: 'PENDING',
    churnReason: null,
    renewalResolvedAt: null,
    renewalOpportunities: [],
    customer: {
      id: 'cu1',
      status: 'ACTIVE',
      personId: 'p1',
      companyId: 'c1',
      accountOwnerId: 'seller',
      accountOwner: { id: 'seller', name: 'Vendedora' },
      person: { name: 'Jane Doe' },
      company: {
        name: 'Acme',
        accountOwnerId: null,
        accountOwner: null,
      },
    },
    ...overrides,
  } as never
}

function asRole(role: 'OWNER' | 'MEMBER' | 'VIEWER') {
  members.findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role })),
  )
}

const defaultSettings = {
  leadReopenStage: 'RECEIVED' as const,
  proposalValidityDays: 15,
  notifyProposalExpiry: true,
  customerInactiveAfterDays: 90,
  renewalLeadDays: 60,
  renewalAutoCreateOpportunity: true,
}

beforeEach(() => {
  vi.resetAllMocks()
  moduleAccess.isEnabled.mockResolvedValue(ok(true))
  asRole('OWNER')
  health.listCrmWorkspaceIds.mockResolvedValue(ok([WS]))
  settings.resolve.mockResolvedValue(ok(defaultSettings))
  growth.listRenewalContracts.mockResolvedValue(ok([]))
  growth.listResolvedRenewals.mockResolvedValue(ok([]))
  growth.findRenewalOpportunity.mockResolvedValue(ok(null))
  records.updateContract.mockImplementation(async (id, data) =>
    ok({ id, ...(data as object) } as never),
  )
  pipelines.resolveDefaultStage.mockResolvedValue(
    ok({ pipelineId: 'pl1', stageId: 's1' }),
  )
  opportunities.create.mockImplementation(async (data) =>
    ok(createFakeCrmOpportunity({ ...data, id: 'op1' } as never)),
  )
  lineItems.create.mockResolvedValue(ok({} as never))
  tasks.create.mockResolvedValue(ok({ id: 'task1' } as never))
  retention.findFallbackUserId.mockResolvedValue(ok('admin'))
  notify.mockResolvedValue(1)
})

describe('renewalTick: renewal deal', () => {
  it('opens the deal inside the lead window for the account owner', async () => {
    growth.listRenewalContracts.mockResolvedValue(
      ok([row({ renewalDate: day(45) })]),
    )

    const result = expectOk(await Service.renewalTick({}, NOW))

    expect(result).toMatchObject({
      workspaces: 1,
      opportunitiesCreated: 1,
      errors: 0,
    })
    expect(growth.listRenewalContracts).toHaveBeenCalledWith(WS, ['ACTIVE'])
    expect(opportunities.create).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: WS,
        kind: 'RENEWAL',
        customerId: 'cu1',
        renewalContractId: 'ct1',
        renewalTermEnd: day(45),
        ownerId: 'seller',
        ownerStrategy: 'PORTFOLIO',
        createdById: 'seller',
        companyId: 'c1',
        pointOfContactId: 'p1',
        productId: 'prod1',
        amount: 1200,
        pipelineId: 'pl1',
        stageId: 's1',
      }),
    )
    expect(lineItems.create).toHaveBeenCalledWith(
      expect.objectContaining({
        opportunityId: 'op1',
        productId: 'prod1',
        unitPrice: 1200,
        billingType: 'YEARLY',
      }),
    )
    expect(records.updateContract).toHaveBeenCalledWith('ct1', {
      renewalStatus: 'IN_NEGOTIATION',
    })
  })

  it('adds a follow-up task for the owner on the deal', async () => {
    growth.listRenewalContracts.mockResolvedValue(
      ok([row({ renewalDate: day(45) })]),
    )
    await Service.renewalTick({}, NOW)
    expect(tasks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: WS,
        assigneeId: 'seller',
        opportunityId: 'op1',
        companyId: 'c1',
        personId: 'p1',
        title: expect.stringContaining('Plano Anual'),
        dueDate: day(38),
      }),
    )
  })

  it('opens it exactly on the lead-window boundary and not a day earlier', async () => {
    growth.listRenewalContracts.mockResolvedValue(
      ok([
        row({ id: 'in', renewalDate: day(60) }),
        row({ id: 'out', renewalDate: day(61) }),
      ]),
    )
    const result = expectOk(await Service.renewalTick({}, NOW))
    expect(result.opportunitiesCreated).toBe(1)
    expect(opportunities.create.mock.calls[0][0].renewalContractId).toBe('in')
  })

  it('follows the workspace lead days', async () => {
    settings.resolve.mockResolvedValue(
      ok({ ...defaultSettings, renewalLeadDays: 30 }),
    )
    growth.listRenewalContracts.mockResolvedValue(
      ok([row({ renewalDate: day(45) })]),
    )
    expect(
      expectOk(await Service.renewalTick({}, NOW)).opportunitiesCreated,
    ).toBe(0)
  })

  it('creates no deal when the workspace turned it off, but still warns', async () => {
    settings.resolve.mockResolvedValue(
      ok({ ...defaultSettings, renewalAutoCreateOpportunity: false }),
    )
    growth.listRenewalContracts.mockResolvedValue(
      ok([row({ renewalDate: day(45) })]),
    )
    const result = expectOk(await Service.renewalTick({}, NOW))
    expect(result.opportunitiesCreated).toBe(0)
    expect(opportunities.create).not.toHaveBeenCalled()
    expect(result.notified).toBe(1)
  })

  it('is idempotent per contract and term', async () => {
    growth.listRenewalContracts.mockResolvedValue(
      ok([row({ renewalDate: day(45) })]),
    )
    growth.findRenewalOpportunity.mockResolvedValue(ok({ id: 'existing' }))

    const result = expectOk(await Service.renewalTick({}, NOW))

    expect(growth.findRenewalOpportunity).toHaveBeenCalledWith('ct1', day(45))
    expect(result.opportunitiesCreated).toBe(0)
    expect(opportunities.create).not.toHaveBeenCalled()
    expect(tasks.create).not.toHaveBeenCalled()
  })

  it('does not reopen a contract already in negotiation or lost', async () => {
    growth.listRenewalContracts.mockResolvedValue(
      ok([
        row({ id: 'a', renewalStatus: 'IN_NEGOTIATION' }),
        row({ id: 'b', renewalStatus: 'CHURNED' }),
      ]),
    )
    expect(
      expectOk(await Service.renewalTick({}, NOW)).opportunitiesCreated,
    ).toBe(0)
  })

  it('skips a rolling monthly contract', async () => {
    growth.listRenewalContracts.mockResolvedValue(
      ok([row({ billingType: 'MONTHLY', endDate: null })]),
    )
    const result = expectOk(await Service.renewalTick({}, NOW))
    expect(result.opportunitiesCreated).toBe(0)
    expect(result.notified).toBe(0)
  })

  it('falls back to a workspace admin when the customer has no owner', async () => {
    growth.listRenewalContracts.mockResolvedValue(
      ok([
        row({
          customer: {
            id: 'cu1',
            status: 'ACTIVE',
            personId: null,
            companyId: 'c1',
            accountOwnerId: null,
            accountOwner: null,
            person: null,
            company: { name: 'Acme', accountOwnerId: null, accountOwner: null },
          },
        }),
      ]),
    )
    await Service.renewalTick({}, NOW)
    expect(opportunities.create).toHaveBeenCalledWith(
      expect.objectContaining({
        createdById: 'admin',
        ownerId: undefined,
        ownerStrategy: undefined,
      }),
    )
    expect(tasks.create).toHaveBeenCalledWith(
      expect.objectContaining({ assigneeId: 'admin' }),
    )
  })

  it('uses the company account owner when the customer has none', async () => {
    growth.listRenewalContracts.mockResolvedValue(
      ok([
        row({
          customer: {
            id: 'cu1',
            status: 'ACTIVE',
            personId: 'p1',
            companyId: 'c1',
            accountOwnerId: null,
            accountOwner: null,
            person: { name: 'Jane' },
            company: {
              name: 'Acme',
              accountOwnerId: 'company-owner',
              accountOwner: { id: 'company-owner', name: 'Dono' },
            },
          },
        }),
      ]),
    )
    await Service.renewalTick({}, NOW)
    expect(opportunities.create.mock.calls[0][0].ownerId).toBe('company-owner')
  })

  it('skips the contract when nobody can own the deal', async () => {
    retention.findFallbackUserId.mockResolvedValue(ok(null))
    growth.listRenewalContracts.mockResolvedValue(
      ok([
        row({
          customer: {
            id: 'cu1',
            status: 'ACTIVE',
            personId: null,
            companyId: null,
            accountOwnerId: null,
            accountOwner: null,
            person: null,
            company: null,
          },
        }),
      ]),
    )
    expect(
      expectOk(await Service.renewalTick({}, NOW)).opportunitiesCreated,
    ).toBe(0)
    expect(opportunities.create).not.toHaveBeenCalled()
  })

  it('never changes the customer status', async () => {
    growth.listRenewalContracts.mockResolvedValue(
      ok([row({ renewalDate: day(-10) })]),
    )
    await Service.renewalTick({}, NOW)
    expect(records.setStatus).not.toHaveBeenCalled()
    expect(records.update).not.toHaveBeenCalled()
  })
})

describe('renewalTick: notices', () => {
  it.each([
    [90, 90],
    [75, 90],
    [60, 60],
    [30, 30],
    [7, 7],
    [3, 7],
  ])('at %i days away it sends the %i-day notice', async (offset, stage) => {
    settings.resolve.mockResolvedValue(
      ok({ ...defaultSettings, renewalAutoCreateOpportunity: false }),
    )
    growth.listRenewalContracts.mockResolvedValue(
      ok([row({ renewalDate: day(offset) })]),
    )

    const result = expectOk(await Service.renewalTick({}, NOW))

    expect(result.notified).toBe(1)
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: WS,
        recipientId: 'seller',
        contractName: 'Plano Anual',
        customerName: 'Jane Doe',
        dedupeKey: `crm-customer-renewal:ct1:${day(offset).toISOString().slice(0, 10)}:${stage}`,
      }),
    )
  })

  it('stays quiet before 90 days', async () => {
    growth.listRenewalContracts.mockResolvedValue(
      ok([row({ renewalDate: day(120) })]),
    )
    expect(expectOk(await Service.renewalTick({}, NOW)).notified).toBe(0)
    expect(notify).not.toHaveBeenCalled()
  })

  it('counts only notices that were really created (dedupe)', async () => {
    notify.mockResolvedValue(0)
    growth.listRenewalContracts.mockResolvedValue(
      ok([row({ renewalDate: day(45) })]),
    )
    expect(expectOk(await Service.renewalTick({}, NOW)).notified).toBe(0)
  })

  it('does not warn about a renewal that was already lost', async () => {
    growth.listRenewalContracts.mockResolvedValue(
      ok([row({ renewalDate: day(20), renewalStatus: 'NOT_RENEWED' })]),
    )
    expectOk(await Service.renewalTick({}, NOW))
    expect(notify).not.toHaveBeenCalled()
  })
})

describe('renewalTick: expiry', () => {
  it('marks an overdue contract expired and tells the owner', async () => {
    settings.resolve.mockResolvedValue(
      ok({ ...defaultSettings, renewalAutoCreateOpportunity: false }),
    )
    growth.listRenewalContracts.mockResolvedValue(
      ok([row({ renewalDate: day(-2) })]),
    )

    const result = expectOk(await Service.renewalTick({}, NOW))

    expect(result.expired).toBe(1)
    expect(records.updateContract).toHaveBeenCalledWith('ct1', {
      status: 'EXPIRED',
    })
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        dedupeKey: expect.stringMatching(/:EXPIRED$/),
        body: 'O contrato venceu sem renovação.',
      }),
    )
  })

  it('does not expire an auto-renewing contract nor announce its expiry', async () => {
    growth.listRenewalContracts.mockResolvedValue(
      ok([row({ renewalDate: day(-2), autoRenew: true })]),
    )
    const result = expectOk(await Service.renewalTick({}, NOW))
    expect(result.expired).toBe(0)
    expect(notify).not.toHaveBeenCalled()
  })

  it('keeps a contract due today', async () => {
    growth.listRenewalContracts.mockResolvedValue(
      ok([row({ renewalDate: day(0) })]),
    )
    expect(expectOk(await Service.renewalTick({}, NOW)).expired).toBe(0)
  })
})

describe('renewalTick: workspaces', () => {
  it('scopes to one workspace', async () => {
    await Service.renewalTick({ workspaceId: 'ws9' }, NOW)
    expect(health.listCrmWorkspaceIds).not.toHaveBeenCalled()
    expect(settings.resolve).toHaveBeenCalledWith('ws9')
  })

  it('counts a failing workspace and goes on', async () => {
    health.listCrmWorkspaceIds.mockResolvedValue(ok(['bad', WS]))
    settings.resolve
      .mockResolvedValueOnce(err(databaseError('down')))
      .mockResolvedValueOnce(ok(defaultSettings))
    const result = expectOk(await Service.renewalTick({}, NOW))
    expect(result).toMatchObject({ workspaces: 2, errors: 1 })
  })

  it('counts a workspace that throws', async () => {
    settings.resolve.mockRejectedValue(new Error('boom'))
    expect(expectOk(await Service.renewalTick({}, NOW)).errors).toBe(1)
  })

  it('propagates a failure to list the workspaces', async () => {
    health.listCrmWorkspaceIds.mockResolvedValue(err(databaseError('down')))
    expectErr(await Service.renewalTick({}, NOW), 'DATABASE_ERROR')
  })
})

describe('list (board)', () => {
  const contracts = [
    row({ id: 'late', renewalDate: day(-5), value: 100, name: 'Atrasado' }),
    row({ id: 'soon', renewalDate: day(10), value: 200, name: 'Em breve' }),
    row({
      id: 'mid',
      renewalDate: day(45),
      value: 300,
      name: 'Meio',
      renewalStatus: 'IN_NEGOTIATION',
      autoRenew: true,
    }),
    row({ id: 'far', renewalDate: day(80), value: 400, name: 'Longe' }),
    row({
      id: 'done',
      renewalDate: day(200),
      value: 999,
      name: 'Renovado',
      renewalStatus: 'RENEWED',
    }),
    row({
      id: 'monthly',
      billingType: 'MONTHLY',
      endDate: null,
      renewalDate: day(5),
      name: 'Mensal',
    }),
  ]
  const query = (extra: Record<string, unknown> = {}) =>
    ({ periodDays: 90, ...extra }) as never

  beforeEach(() => {
    growth.listRenewalContracts.mockResolvedValue(ok(contracts))
    growth.listResolvedRenewals.mockResolvedValue(
      ok([
        { value: 1000, renewalStatus: 'RENEWED' },
        { value: 250, renewalStatus: 'CHURNED' },
        { value: 250, renewalStatus: 'NOT_RENEWED' },
      ]),
    )
  })

  it('lists the open renewals by due date with their bucket', async () => {
    const board = expectOk(await Service.list('u1', WS, query(), NOW))
    expect(board.rows.map((r) => r.contractId)).toEqual([
      'late',
      'soon',
      'mid',
      'far',
    ])
    expect(board.rows.map((r) => r.bucket)).toEqual([
      'OVERDUE',
      'D0_30',
      'D31_60',
      'D61_90',
    ])
    expect(board.rows[2]).toMatchObject({
      autoRenew: true,
      renewalStatus: 'IN_NEGOTIATION',
      ownerId: 'seller',
      ownerName: 'Vendedora',
      customerName: 'Jane Doe',
      contractName: 'Meio',
      daysUntilDue: 45,
    })
  })

  it('summarizes every bucket', async () => {
    const board = expectOk(await Service.list('u1', WS, query(), NOW))
    expect(board.buckets).toEqual([
      { bucket: 'OVERDUE', count: 1, value: 100 },
      { bucket: 'D0_30', count: 1, value: 200 },
      { bucket: 'D31_60', count: 1, value: 300 },
      { bucket: 'D61_90', count: 1, value: 400 },
      { bucket: 'LATER', count: 0, value: 0 },
    ])
  })

  it('computes the renewal KPIs', async () => {
    const board = expectOk(await Service.list('u1', WS, query(), NOW))
    expect(board.kpis).toEqual({
      renewedCount: 1,
      lostCount: 2,
      renewalRate: 1 / 3,
      renewedValue: 1000,
      churnedValue: 500,
      valueAtRisk: 1000,
      periodDays: 90,
    })
    expect(growth.listResolvedRenewals).toHaveBeenCalledWith(
      WS,
      new Date(NOW.getTime() - 90 * 86_400_000),
    )
  })

  it('filters by bucket without changing the bucket totals', async () => {
    const board = expectOk(
      await Service.list('u1', WS, query({ bucket: 'D0_30' }), NOW),
    )
    expect(board.rows.map((r) => r.contractId)).toEqual(['soon'])
    expect(board.buckets.find((b) => b.bucket === 'OVERDUE')?.count).toBe(1)
  })

  it('filters by renewal status, auto-renew, owner and search', async () => {
    expect(
      expectOk(
        await Service.list('u1', WS, query({ status: 'RENEWED' }), NOW),
      ).rows.map((r) => r.contractId),
    ).toEqual(['done'])
    expect(
      expectOk(
        await Service.list('u1', WS, query({ autoRenew: 'yes' }), NOW),
      ).rows.map((r) => r.contractId),
    ).toEqual(['mid'])
    expect(
      expectOk(
        await Service.list('u1', WS, query({ ownerId: 'nobody' }), NOW),
      ).rows,
    ).toEqual([])
    expect(
      expectOk(await Service.list('u1', WS, query({ q: 'longe' }), NOW)).rows.map(
        (r) => r.contractId,
      ),
    ).toEqual(['far'])
  })

  it('needs read access to the CRM customers', async () => {
    moduleAccess.isEnabled.mockResolvedValue(ok(false))
    expectErr(await Service.list('u1', WS, query(), NOW), 'MODULE_DISABLED')
  })
})

describe('setRenewalStatus', () => {
  const contract = (overrides: Record<string, unknown> = {}) =>
    ({
      id: 'ct1',
      customerId: 'cu1',
      workspaceId: WS,
      productId: 'prod1',
      name: 'Plano',
      value: 1200,
      billingType: 'YEARLY',
      status: 'ACTIVE',
      renewalStatus: 'IN_NEGOTIATION',
      autoRenew: false,
      startDate: day(-300),
      endDate: null,
      renewalDate: day(30),
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    }) as never

  beforeEach(() => {
    records.findContract.mockResolvedValue(ok(contract()))
    records.updateContract.mockImplementation(async (id, data) =>
      ok({ ...(contract() as object), id, ...(data as object) } as never),
    )
  })

  it('stores a lost renewal with its churn reason and leaves the customer alone', async () => {
    const result = expectOk(
      await Service.setRenewalStatus(
        'u1',
        WS,
        'cu1',
        'ct1',
        { renewalStatus: 'CHURNED', churnReason: 'Foi para o concorrente' },
        NOW,
      ),
    )
    expect(records.updateContract).toHaveBeenCalledWith('ct1', {
      renewalStatus: 'CHURNED',
      churnReason: 'Foi para o concorrente',
      renewalResolvedAt: NOW,
    })
    expect(result.renewalStatus).toBe('CHURNED')
    expect(records.setStatus).not.toHaveBeenCalled()
  })

  it('pushes the term forward when marked renewed by hand', async () => {
    await Service.setRenewalStatus(
      'u1',
      WS,
      'cu1',
      'ct1',
      { renewalStatus: 'RENEWED' },
      NOW,
    )
    const data = records.updateContract.mock.calls[0][1]
    expect(data).toMatchObject({
      renewalStatus: 'RENEWED',
      churnReason: null,
      status: 'ACTIVE',
    })
    expect((data.renewalDate as Date).getUTCFullYear()).toBe(
      day(30).getUTCFullYear() + 1,
    )
  })

  it('does not extend again a contract already renewed', async () => {
    records.findContract.mockResolvedValue(
      ok(contract({ renewalStatus: 'RENEWED' })),
    )
    await Service.setRenewalStatus(
      'u1',
      WS,
      'cu1',
      'ct1',
      { renewalStatus: 'RENEWED' },
      NOW,
    )
    expect(records.updateContract.mock.calls[0][1]).not.toHaveProperty(
      'renewalDate',
    )
  })

  it('reopens a decision back to pending without a resolution date', async () => {
    await Service.setRenewalStatus(
      'u1',
      WS,
      'cu1',
      'ct1',
      { renewalStatus: 'PENDING' },
      NOW,
    )
    expect(records.updateContract).toHaveBeenCalledWith('ct1', {
      renewalStatus: 'PENDING',
      churnReason: null,
      renewalResolvedAt: null,
    })
  })

  it('refuses a contract of another customer', async () => {
    records.findContract.mockResolvedValue(
      err(notFound('CrmCustomerContract')),
    )
    expectErr(
      await Service.setRenewalStatus('u1', WS, 'cu1', 'x', {
        renewalStatus: 'PENDING',
      }),
      'RESOURCE_NOT_FOUND',
    )
  })

  it('needs edit permission', async () => {
    asRole('VIEWER')
    expectErr(
      await Service.setRenewalStatus('u1', WS, 'cu1', 'ct1', {
        renewalStatus: 'PENDING',
      }),
      'FORBIDDEN',
    )
    expect(records.updateContract).not.toHaveBeenCalled()
  })
})
