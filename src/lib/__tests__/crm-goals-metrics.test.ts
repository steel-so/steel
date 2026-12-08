import { describe, expect, it, vi } from 'vitest'
import {
  GOAL_METRIC_KEYS,
  GOAL_METRICS,
  type GoalDb,
  type GoalMetricContext,
  totalOf,
} from '@/src/lib/crm-goals/metrics'

const ctx: GoalMetricContext = {
  workspaceId: 'ws1',
  userIds: ['u1', 'u2'],
  from: new Date('2026-12-07T03:00:00Z'),
  to: new Date('2026-12-14T03:00:00Z'),
  now: new Date('2026-12-10T12:00:00Z'),
}

function fakeDb(overrides: Record<string, unknown> = {}): GoalDb {
  const model = (extra: Record<string, unknown> = {}) => ({
    groupBy: vi.fn().mockResolvedValue([]),
    findMany: vi.fn().mockResolvedValue([]),
    ...extra,
  })
  return {
    crmLead: model(),
    crmLeadContactAttempt: model(),
    crmLeadMeeting: model(),
    crmLeadProposalPresentation: model(),
    crmLeadQualification: model(),
    crmProposal: model(),
    crmContract: model(),
    crmCampaign: model(),
    crmOpportunity: model(),
    crmOpportunityLineItem: model(),
    document: model(),
    ...overrides,
  } as unknown as GoalDb
}

describe('GOAL_METRICS registry', () => {
  it('has a definition with a query for every metric key', () => {
    for (const key of GOAL_METRIC_KEYS) {
      const def = GOAL_METRICS[key]
      expect(def.label).toBeTruthy()
      expect(typeof def.query).toBe('function')
    }
  })

  it('every query resolves to an empty map on an empty database', async () => {
    const db = fakeDb()
    for (const key of GOAL_METRIC_KEYS) {
      const values = await GOAL_METRICS[key].query(db, ctx)
      expect(values.size).toBe(0)
    }
  })
})

describe('leads metrics', () => {
  it('LEADS_CAPTURED counts leads created per owner in one grouped query', async () => {
    const groupBy = vi.fn().mockResolvedValue([
      { ownerId: 'u1', _count: { _all: 4 } },
      { ownerId: 'u2', _count: { _all: 1 } },
    ])
    const db = fakeDb({ crmLead: { groupBy } })
    const values = await GOAL_METRICS.LEADS_CAPTURED.query(db, ctx)
    expect(groupBy).toHaveBeenCalledTimes(1)
    expect(groupBy.mock.calls[0][0].where).toMatchObject({
      workspaceId: 'ws1',
      deletedAt: null,
      createdAt: { gte: ctx.from, lt: ctx.to },
    })
    expect(totalOf(values, ctx.userIds)).toBe(5)
  })

  it('LEADS_WORKED counts distinct leads across attempts, meetings and presentations', async () => {
    const db = fakeDb({
      crmLeadContactAttempt: {
        groupBy: vi.fn().mockResolvedValue([
          { createdById: 'u1', leadId: 'l1' },
          { createdById: 'u1', leadId: 'l2' },
        ]),
      },
      crmLeadMeeting: {
        groupBy: vi
          .fn()
          .mockResolvedValue([{ createdById: 'u1', leadId: 'l2' }]),
      },
      crmLeadProposalPresentation: {
        groupBy: vi.fn().mockResolvedValue([
          { createdById: 'u1', leadId: 'l3' },
          { createdById: 'u2', leadId: 'l1' },
        ]),
      },
      crmLeadQualification: {
        findMany: vi
          .fn()
          .mockResolvedValue([{ qualifiedById: 'u2', leadId: 'l1' }]),
      },
    })
    const values = await GOAL_METRICS.LEADS_WORKED.query(db, ctx)
    expect(values.get('u1')).toBe(3)
    expect(values.get('u2')).toBe(1)
  })

  it('LEADS_QUALIFIED merges REACHED attempts and qualifications without double counting', async () => {
    const attempts = vi
      .fn()
      .mockResolvedValue([{ createdById: 'u1', leadId: 'l1' }])
    const db = fakeDb({
      crmLeadContactAttempt: { groupBy: attempts },
      crmLeadQualification: {
        findMany: vi.fn().mockResolvedValue([
          { qualifiedById: 'u1', leadId: 'l1' },
          { qualifiedById: 'u1', leadId: 'l9' },
        ]),
      },
    })
    const values = await GOAL_METRICS.LEADS_QUALIFIED.query(db, ctx)
    expect(attempts.mock.calls[0][0].where.outcome).toBe('REACHED')
    expect(values.get('u1')).toBe(2)
  })
})

describe('MEETINGS_DONE', () => {
  it('only counts meetings that already happened', async () => {
    const groupBy = vi
      .fn()
      .mockResolvedValue([{ createdById: 'u1', _count: { _all: 2 } }])
    const db = fakeDb({ crmLeadMeeting: { groupBy } })
    const values = await GOAL_METRICS.MEETINGS_DONE.query(db, ctx)
    expect(groupBy.mock.calls[0][0].where.scheduledAt).toEqual({
      gte: ctx.from,
      lt: ctx.now,
    })
    expect(values.get('u1')).toBe(2)
  })

  it('uses the period end when it is before now', async () => {
    const groupBy = vi.fn().mockResolvedValue([])
    const db = fakeDb({ crmLeadMeeting: { groupBy } })
    await GOAL_METRICS.MEETINGS_DONE.query(db, {
      ...ctx,
      now: new Date('2027-01-01T00:00:00Z'),
    })
    expect(groupBy.mock.calls[0][0].where.scheduledAt.lt).toEqual(ctx.to)
  })
})

describe('PROPOSALS_SENT', () => {
  it('counts documents plus legacy proposals that were not migrated', async () => {
    const db = fakeDb({
      document: {
        groupBy: vi
          .fn()
          .mockResolvedValue([{ ownerId: 'u1', _count: { _all: 2 } }]),
        findMany: vi.fn().mockResolvedValue([{ legacyProposalId: 'p1' }]),
      },
      crmProposal: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'p1', responsibleId: 'u1' },
          { id: 'p2', responsibleId: 'u1' },
          { id: 'p3', responsibleId: 'u2' },
        ]),
      },
    })
    const values = await GOAL_METRICS.PROPOSALS_SENT.query(db, ctx)
    expect(values.get('u1')).toBe(3)
    expect(values.get('u2')).toBe(1)
  })
})

describe('CONTRACTS_SIGNED adapter', () => {
  it('counts contracts started by owner', async () => {
    const db = fakeDb({
      crmContract: {
        groupBy: vi
          .fn()
          .mockResolvedValue([{ ownerId: 'u1', _count: { _all: 2 } }]),
      },
    })
    const values = await GOAL_METRICS.CONTRACTS_SIGNED.query(db, ctx)
    expect(values.get('u1')).toBe(2)
  })

  it('falls back to accepted proposals when the contracts model fails', async () => {
    const db = fakeDb({
      crmContract: {
        groupBy: vi.fn().mockRejectedValue(new Error('no table')),
      },
      crmProposal: {
        groupBy: vi
          .fn()
          .mockResolvedValue([{ responsibleId: 'u2', _count: { _all: 3 } }]),
      },
    })
    const values = await GOAL_METRICS.CONTRACTS_SIGNED.query(db, ctx)
    expect(values.get('u2')).toBe(3)
  })
})

describe('CAMPAIGNS_SENT', () => {
  it('counts campaigns launched in the window by creator', async () => {
    const groupBy = vi
      .fn()
      .mockResolvedValue([{ createdById: 'u1', _count: { _all: 2 } }])
    const db = fakeDb({ crmCampaign: { groupBy } })
    const values = await GOAL_METRICS.CAMPAIGNS_SENT.query(db, ctx)
    expect(groupBy.mock.calls[0][0].where.launchedAt).toEqual({
      gte: ctx.from,
      lt: ctx.to,
    })
    expect(values.get('u1')).toBe(2)
  })
})

describe('sales metrics', () => {
  it('SALES_WON counts won opportunities by owner', async () => {
    const db = fakeDb({
      crmOpportunity: {
        groupBy: vi
          .fn()
          .mockResolvedValue([{ ownerId: 'u1', _count: { _all: 3 } }]),
      },
    })
    expect((await GOAL_METRICS.SALES_WON.query(db, ctx)).get('u1')).toBe(3)
  })

  it('SALES_VALUE sums amounts and tolerates null sums', async () => {
    const db = fakeDb({
      crmOpportunity: {
        groupBy: vi.fn().mockResolvedValue([
          { ownerId: 'u1', _sum: { amount: '1500.50' } },
          { ownerId: 'u2', _sum: { amount: null } },
        ]),
      },
    })
    const values = await GOAL_METRICS.SALES_VALUE.query(db, ctx)
    expect(values.get('u1')).toBe(1500.5)
    expect(values.has('u2')).toBe(false)
  })

  it('MRR counts monthly items fully and yearly items divided by 12', async () => {
    const findMany = vi.fn().mockResolvedValue([
      { total: '300', billingType: 'MONTHLY', opportunity: { ownerId: 'u1' } },
      { total: '1200', billingType: 'YEARLY', opportunity: { ownerId: 'u1' } },
      { total: '100', billingType: 'MONTHLY', opportunity: { ownerId: 'u2' } },
    ])
    const db = fakeDb({ crmOpportunityLineItem: { findMany } })
    const values = await GOAL_METRICS.MRR.query(db, ctx)
    expect(findMany).toHaveBeenCalledTimes(1)
    expect(values.get('u1')).toBe(400)
    expect(values.get('u2')).toBe(100)
    expect(totalOf(values, ctx.userIds)).toBe(500)
  })
})

describe('totalOf()', () => {
  it('sums only the requested users', () => {
    const values = new Map([
      ['u1', 2],
      ['u2', 3],
      ['u3', 10],
    ])
    expect(totalOf(values, ['u1', 'u2'])).toBe(5)
    expect(totalOf(values, [])).toBe(0)
  })
})
