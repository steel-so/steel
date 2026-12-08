import { describe, expect, it } from 'vitest'
import {
  buildSalesPerformance,
  type SalesPerformanceInput,
} from '../crm-reports/sales-performance/build'
import { SALES_KPI_DEFINITIONS } from '../crm-reports/sales-performance/definitions'

const d = (iso: string) => new Date(iso)

function input(
  overrides: Partial<SalesPerformanceInput> = {},
): SalesPerformanceInput {
  return {
    from: d('2026-12-01T03:00:00Z'),
    to: d('2027-01-01T03:00:00Z'),
    timeZone: 'America/Sao_Paulo',
    users: [
      { id: 'u1', name: 'Ana' },
      { id: 'u2', name: 'Bruno' },
      { id: 'u3', name: 'Carla' },
    ],
    teams: [
      { id: 't1', name: 'Inside Sales', memberIds: ['u1', 'u2'] },
      { id: 't2', name: 'Pós-venda', memberIds: ['u3'] },
    ],
    showTeams: true,
    cohort: [
      {
        id: 'l1',
        stage: 'WON',
        createdAt: d('2026-12-02T10:00:00Z'),
        firstContactAt: d('2026-12-02T11:00:00Z'),
        firstProposalAt: d('2026-12-04T10:00:00Z'),
      },
      {
        id: 'l2',
        stage: 'PROPOSAL_SENT',
        createdAt: d('2026-12-02T12:00:00Z'),
        firstContactAt: d('2026-12-02T15:00:00Z'),
        firstProposalAt: null,
      },
      {
        id: 'l3',
        stage: 'RECEIVED',
        createdAt: d('2026-12-03T12:00:00Z'),
        firstContactAt: null,
        firstProposalAt: null,
      },
    ],
    stageEvents: [
      {
        leadId: 'l2',
        fromStage: 'RECEIVED',
        toStage: 'PROPOSAL_SENT',
        createdAt: d('2026-12-03T12:00:00Z'),
      },
    ],
    closed: [
      {
        id: 'l1',
        createdAt: d('2026-12-02T10:00:00Z'),
        closedAt: d('2026-12-12T10:00:00Z'),
        result: 'WON',
      },
      {
        id: 'l9',
        createdAt: d('2026-11-20T10:00:00Z'),
        closedAt: d('2026-12-05T10:00:00Z'),
        result: 'WON',
      },
      {
        id: 'l8',
        createdAt: d('2026-12-01T10:00:00Z'),
        closedAt: d('2026-12-03T10:00:00Z'),
        result: 'LOST',
      },
    ],
    activity: [
      {
        userId: 'u1',
        contacts: 5,
        meetings: 2,
        proposals: 1,
        workedLeadIds: ['l1', 'l2'],
      },
      {
        userId: 'u2',
        contacts: 1,
        meetings: 0,
        proposals: 0,
        workedLeadIds: ['l3'],
      },
      {
        userId: 'ghost',
        contacts: 99,
        meetings: 99,
        proposals: 99,
        workedLeadIds: ['lx'],
      },
    ],
    sales: [
      {
        ownerId: 'u1',
        amount: 1000,
        monthlyRecurring: 0,
        at: d('2026-12-12T10:00:00Z'),
      },
      {
        ownerId: 'u1',
        amount: 600,
        monthlyRecurring: 600,
        at: d('2026-12-20T10:00:00Z'),
      },
      {
        ownerId: 'u2',
        amount: 2400,
        monthlyRecurring: 200,
        at: d('2026-12-15T10:00:00Z'),
      },
    ],
    replies: {
      leadReplies: [60, 120, 600],
      agentReplies: [
        { userId: 'u1', seconds: 30 },
        { userId: 'u1', seconds: 90 },
        { userId: 'u2', seconds: 300 },
      ],
      firstResponses: [],
    },
    contractMonthly: [100, 83.33],
    goals: [
      { scope: 'USER', ownerUserId: 'u1', teamId: null, ratio: 1 },
      { scope: 'USER', ownerUserId: 'u2', teamId: null, ratio: 0.5 },
      { scope: 'TEAM', ownerUserId: null, teamId: 't1', ratio: 0.75 },
    ],
    ...overrides,
  }
}

const kpiValue = (
  output: ReturnType<typeof buildSalesPerformance>,
  key: string,
) => {
  const kpi = output.kpis.find((item) => item.key === key)
  if (!kpi) throw new Error(`no KPI ${key}`)
  return kpi.value
}

describe('buildSalesPerformance KPIs', () => {
  const output = buildSalesPerformance(input())

  it('should average the lead and the user reply times, with the median beside', () => {
    expect(kpiValue(output, 'leadResponseTime')).toBe(260)
    expect(kpiValue(output, 'leadResponseTimeMedian')).toBe(120)
    expect(kpiValue(output, 'userResponseTime')).toBe(140)
    expect(kpiValue(output, 'userResponseTimeMedian')).toBe(90)
  })

  it('should leave a metric without samples empty (sem dados), not zero', () => {
    expect(kpiValue(output, 'userFirstResponse')).toBeNull()
    expect(kpiValue(output, 'userFirstResponseMedian')).toBeNull()
  })

  it('should time capture to first contact, ignoring leads never contacted', () => {
    expect(kpiValue(output, 'captureToFirstContact')).toBe(7200)
    expect(kpiValue(output, 'captureToFirstContactMedian')).toBe(7200)
  })

  it('should time capture to proposal, falling back to the stage event', () => {
    expect(kpiValue(output, 'captureToProposal')).toBe(129600)
  })

  it('should time capture to close over won and lost, and the cycle over wins only', () => {
    expect(kpiValue(output, 'captureToClose')).toBe(777600)
    expect(kpiValue(output, 'captureToCloseMedian')).toBe(864000)
    expect(kpiValue(output, 'salesCycle')).toBe(1080000)
    expect(kpiValue(output, 'salesCycleMedian')).toBe(1080000)
  })

  it('should total the revenue and take the ticket over the number of sales', () => {
    expect(kpiValue(output, 'totalRevenue')).toBe(4000)
    expect(kpiValue(output, 'salesCount')).toBe(3)
    expect(kpiValue(output, 'averageTicket')).toBe(1333.33)
  })

  it('should split the new MRR of the period from the MRR of the portfolio', () => {
    expect(kpiValue(output, 'newMrr')).toBe(800)
    expect(kpiValue(output, 'mrr')).toBe(183.33)
    expect(kpiValue(output, 'arr')).toBe(2199.96)
  })

  it('should average the goal attainment and report the conversion', () => {
    expect(kpiValue(output, 'goalAttainment')).toBe(0.75)
    expect(kpiValue(output, 'leadsCaptured')).toBe(3)
    expect(kpiValue(output, 'conversionRate')).toBe(0.3333)
  })

  it('should carry the pt-BR definition of every KPI in its hint', () => {
    for (const kpi of output.kpis.filter(
      (item) => !item.key.endsWith('Median'),
    )) {
      expect(kpi.hint, kpi.key).toBe(
        SALES_KPI_DEFINITIONS[kpi.key as keyof typeof SALES_KPI_DEFINITIONS]
          .hint,
      )
    }
  })

  it('should return empty values, never NaN, for a period without data', () => {
    const empty = buildSalesPerformance(
      input({
        cohort: [],
        stageEvents: [],
        closed: [],
        activity: [],
        sales: [],
        contractMonthly: [],
        goals: [],
        replies: { leadReplies: [], agentReplies: [], firstResponses: [] },
      }),
    )

    expect(kpiValue(empty, 'averageTicket')).toBeNull()
    expect(kpiValue(empty, 'goalAttainment')).toBeNull()
    expect(kpiValue(empty, 'conversionRate')).toBeNull()
    expect(kpiValue(empty, 'totalRevenue')).toBe(0)
    expect(kpiValue(empty, 'mrr')).toBe(0)
    for (const kpi of empty.kpis) {
      expect(Number.isNaN(kpi.value ?? 0), kpi.key).toBe(false)
    }
  })
})

describe('buildSalesPerformance tables', () => {
  const output = buildSalesPerformance(input())

  it('should rank the individual rows by revenue and ignore users out of view', () => {
    expect(output.userRows.map((row) => [row.rank, row.name])).toEqual([
      [1, 'Bruno'],
      [2, 'Ana'],
      [3, 'Carla'],
    ])
  })

  it('should fill each individual row', () => {
    expect(output.userRows[1]).toMatchObject({
      userId: 'u1',
      leadsWorked: 2,
      contacts: 5,
      meetings: 2,
      proposals: 1,
      sales: 2,
      revenue: 1600,
      ticket: 800,
      responseTime: 60,
      goalAttainment: 1,
    })
    expect(output.userRows[0]).toMatchObject({
      sales: 1,
      revenue: 2400,
      ticket: 2400,
      responseTime: 300,
      goalAttainment: 0.5,
    })
  })

  it('should show an idle user with empty ticket, response time and goal', () => {
    expect(output.userRows[2]).toMatchObject({
      name: 'Carla',
      leadsWorked: 0,
      sales: 0,
      revenue: 0,
      ticket: null,
      responseTime: null,
      goalAttainment: null,
    })
  })

  it('should aggregate the team row from its members, with distinct leads and pooled replies', () => {
    expect(output.teamRows[0]).toMatchObject({
      teamId: 't1',
      name: 'Inside Sales',
      members: 2,
      rank: 1,
      leadsWorked: 3,
      contacts: 6,
      meetings: 2,
      proposals: 1,
      sales: 3,
      revenue: 4000,
      ticket: 1333.33,
      responseTime: 140,
      goalAttainment: 0.75,
    })
    expect(output.teamRows[1]).toMatchObject({
      teamId: 't2',
      goalAttainment: null,
      sales: 0,
    })
  })

  it('should count a lead worked by two members of a team once', () => {
    const shared = buildSalesPerformance(
      input({
        activity: [
          {
            userId: 'u1',
            contacts: 1,
            meetings: 0,
            proposals: 0,
            workedLeadIds: ['l1'],
          },
          {
            userId: 'u2',
            contacts: 1,
            meetings: 0,
            proposals: 0,
            workedLeadIds: ['l1'],
          },
        ],
      }),
    )

    expect(shared.teamRows[0]).toMatchObject({ teamId: 't1', leadsWorked: 1 })
  })

  it('should leave the team table empty when the viewer does not see teams', () => {
    expect(buildSalesPerformance(input({ showTeams: false })).teamRows).toEqual(
      [],
    )
  })

  it('should only list the teams that have a member in view', () => {
    const own = buildSalesPerformance(
      input({ users: [{ id: 'u1', name: 'Ana' }] }),
    )

    expect(own.teamRows.map((row) => row.teamId)).toEqual(['t1'])
    expect(own.teamRows[0]).toMatchObject({ members: 1, revenue: 1600 })
  })
})

describe('buildSalesPerformance series', () => {
  const output = buildSalesPerformance(input())
  const series = (key: string) => output.series.find((item) => item.key === key)

  it('should chart the funnel and the conversion between stages', () => {
    expect(series('funnel')?.points[0]).toEqual({
      label: 'Lead recebido',
      value: 3,
    })
    expect(series('conversionByStage')?.points[0]).toEqual({
      label: 'Lead recebido',
      value: 0.6667,
    })
  })

  it('should chart the revenue and the cycle time by month', () => {
    expect(series('revenueTrend')?.points).toEqual([
      { label: '12/2026', value: 4000 },
    ])
    expect(series('cycleTrend')?.points).toEqual([
      { label: '12/2026', value: 1080000 },
    ])
  })

  it('should fill months without revenue with zero and skip months without a cycle', () => {
    const wide = buildSalesPerformance(
      input({ from: d('2026-10-01T03:00:00Z'), to: d('2027-01-01T03:00:00Z') }),
    )
    const trend = wide.series.find((item) => item.key === 'revenueTrend')
    const cycle = wide.series.find((item) => item.key === 'cycleTrend')

    expect(trend?.points.map((point) => point.value)).toEqual([0, 0, 4000])
    expect(cycle?.points).toHaveLength(1)
  })
})
