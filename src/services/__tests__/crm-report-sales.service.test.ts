import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { forbidden } from '@/src/errors'
import type { ReportFilters } from '@/src/lib/crm-reports/types'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/lib/prisma', () => ({ prisma: {} }))
vi.mock('../authz')
vi.mock('../crm-settings.service')
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-goal.repository')
vi.mock('@/src/lib/crm-reports/sales-performance/queries')
vi.mock('@/src/lib/crm-goals/evaluate')

import { measureGoals } from '@/src/lib/crm-goals/evaluate'
import { loadSalesData } from '@/src/lib/crm-reports/sales-performance/queries'
import { CrmGoalRepository } from '@/src/repositories/crm-goal.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { assertModuleMember } from '../authz'
import {
  CrmReportSalesService,
  salesPerformanceReport,
} from '../crm-report-sales.service'
import { CrmSettingsService } from '../crm-settings.service'

const NOW = new Date('2026-12-20T15:00:00Z')
const filters: ReportFilters = {
  from: new Date('2026-12-01T03:00:00Z'),
  to: new Date('2027-01-01T03:00:00Z'),
}

const members = ['me', 'ana', 'bruno'].map((id) => ({
  userId: id,
  user: { id, name: id.toUpperCase(), email: `${id}@x.com`, image: null },
}))

function viewer(isPrivileged: boolean, visibility: 'ALL' | 'OWN') {
  vi.mocked(assertModuleMember).mockResolvedValue(
    ok({
      role: isPrivileged ? 'ADMIN' : 'MEMBER',
      isPrivileged,
      permissions: null,
    }),
  )
  vi.mocked(CrmSettingsService.resolve).mockResolvedValue(
    ok({ reportsMemberVisibility: visibility } as never),
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(MembershipRepository.listWithUserByWorkspace).mockResolvedValue(
    ok(members as never),
  )
  vi.mocked(CrmGoalRepository.listTeams).mockResolvedValue(
    ok([
      { id: 't1', name: 'Time 1', memberIds: ['ana', 'bruno'] },
      { id: 't2', name: 'Time 2', memberIds: ['me'] },
    ]),
  )
  vi.mocked(CrmGoalRepository.listByWorkspace).mockResolvedValue(ok([]))
  vi.mocked(measureGoals).mockResolvedValue(new Map())
  vi.mocked(loadSalesData).mockResolvedValue({
    cohort: [],
    stageEvents: [],
    closed: [],
    activity: [],
    sales: [],
    contractMonthly: [],
    replies: { leadReplies: [], agentReplies: [], firstResponses: [] },
    truncated: [],
  })
})

const loaderUserIds = () => vi.mocked(loadSalesData).mock.calls[0][1].userIds

describe('CrmReportSalesService.run', () => {
  it('should propagate an access failure without loading anything', async () => {
    vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden()))

    expectErr(
      await CrmReportSalesService.run('me', 'ws1', filters, NOW),
      'FORBIDDEN',
    )
    expect(loadSalesData).not.toHaveBeenCalled()
  })

  it('should require the reports VIEW permission', async () => {
    viewer(true, 'OWN')
    await CrmReportSalesService.run('me', 'ws1', filters, NOW)

    expect(assertModuleMember).toHaveBeenCalledWith('me', 'ws1', 'CRM', {
      resource: 'reports',
      action: 'VIEW',
    })
  })

  it('should reject an empty or inverted period and one that is too long', async () => {
    viewer(true, 'OWN')

    expectErr(
      await CrmReportSalesService.run(
        'me',
        'ws1',
        { from: filters.to, to: filters.from },
        NOW,
      ),
      'VALIDATION_ERROR',
    )
    expectErr(
      await CrmReportSalesService.run(
        'me',
        'ws1',
        { from: new Date('2020-01-01T00:00:00Z'), to: filters.to },
        NOW,
      ),
      'VALIDATION_ERROR',
    )
  })

  it('should show every member to a manager', async () => {
    viewer(true, 'OWN')

    const report = expectOk(
      await CrmReportSalesService.run('me', 'ws1', filters, NOW),
    )

    expect(loaderUserIds()).toBeNull()
    expect(report.rows.map((row) => row.userId).sort()).toEqual([
      'ana',
      'bruno',
      'me',
    ])
    expect(report.scope).toEqual({
      isManager: true,
      seesEveryone: true,
      seesTeams: true,
    })
    expect(report.tables.team.rows).toHaveLength(2)
  })

  it('should limit a member to their own row by default', async () => {
    viewer(false, 'OWN')

    const report = expectOk(
      await CrmReportSalesService.run('me', 'ws1', filters, NOW),
    )

    expect(loaderUserIds()).toEqual(['me'])
    expect(report.rows.map((row) => row.userId)).toEqual(['me'])
    expect(report.tables.individual.rows).toEqual(report.rows)
    expect(report.tables.team.rows).toEqual([])
    expect(report.scope).toEqual({
      isManager: false,
      seesEveryone: false,
      seesTeams: false,
    })
  })

  it('should give a member nothing when they filter by someone else', async () => {
    viewer(false, 'OWN')

    const report = expectOk(
      await CrmReportSalesService.run(
        'me',
        'ws1',
        { ...filters, userIds: ['ana'] },
        NOW,
      ),
    )

    expect(loaderUserIds()).toEqual([])
    expect(report.rows).toEqual([])
  })

  it('should show the whole team to a member when the manager allowed it', async () => {
    viewer(false, 'ALL')

    const report = expectOk(
      await CrmReportSalesService.run('me', 'ws1', filters, NOW),
    )

    expect(loaderUserIds()).toBeNull()
    expect(report.rows).toHaveLength(3)
    expect(report.scope).toMatchObject({ isManager: false, seesEveryone: true })
  })

  it('should turn the team filter into its members for the queries', async () => {
    viewer(true, 'OWN')

    const report = expectOk(
      await CrmReportSalesService.run(
        'me',
        'ws1',
        { ...filters, teamIds: ['t1'] },
        NOW,
      ),
    )

    expect([...(loaderUserIds() ?? [])].sort()).toEqual(['ana', 'bruno'])
    expect(report.rows.map((row) => row.userId).sort()).toEqual([
      'ana',
      'bruno',
    ])
    expect(vi.mocked(loadSalesData).mock.calls[0][1].filters.teamIds).toEqual([
      't1',
    ])
  })

  it('should measure each goal in its period at the end of the window and report the attainment', async () => {
    viewer(true, 'OWN')
    vi.mocked(CrmGoalRepository.listByWorkspace).mockResolvedValue(
      ok([
        {
          id: 'g1',
          workspaceId: 'ws1',
          metric: 'SALES_VALUE',
          scope: 'USER',
          ownerUserId: 'ana',
          teamId: null,
          team: null,
          periodicity: 'MONTHLY',
          target: 1000,
          customStartsAt: null,
          customEndsAt: null,
        },
      ] as never),
    )
    vi.mocked(measureGoals).mockResolvedValue(
      new Map([
        [
          'g1',
          {
            period: { start: new Date(), end: new Date() },
            achieved: 600,
            byUser: new Map(),
          },
        ],
      ]),
    )

    const report = expectOk(
      await CrmReportSalesService.run('me', 'ws1', filters, NOW),
    )

    const ana = report.rows.find((row) => row.userId === 'ana')
    expect(ana?.goalAttainment).toBe(0.6)
    expect(report.kpis.find((kpi) => kpi.key === 'goalAttainment')?.value).toBe(
      0.6,
    )
    const periodOf = vi.mocked(measureGoals).mock.calls[0][3]
    const period = periodOf?.({
      id: 'g1',
      workspaceId: 'ws1',
      metric: 'SALES_VALUE',
      periodicity: 'MONTHLY',
      customStartsAt: null,
      customEndsAt: null,
      userIds: ['ana'],
    })
    expect(period?.start.toISOString()).toBe('2026-12-01T03:00:00.000Z')
  })

  it('should skip the goals of people out of view', async () => {
    viewer(false, 'OWN')
    vi.mocked(CrmGoalRepository.listByWorkspace).mockResolvedValue(
      ok([
        {
          id: 'g1',
          workspaceId: 'ws1',
          metric: 'SALES_VALUE',
          scope: 'USER',
          ownerUserId: 'ana',
          teamId: null,
          team: null,
          periodicity: 'MONTHLY',
          target: 1000,
          customStartsAt: null,
          customEndsAt: null,
        },
      ] as never),
    )

    expectOk(await CrmReportSalesService.run('me', 'ws1', filters, NOW))

    expect(measureGoals).not.toHaveBeenCalled()
  })

  it('should echo the contract: id, title, filters, KPIs, columns and series', async () => {
    viewer(true, 'OWN')

    const report = expectOk(
      await CrmReportSalesService.run('me', 'ws1', filters, NOW),
    )

    expect(report).toMatchObject({
      id: 'sales-performance',
      title: 'Desempenho comercial',
      generatedAt: NOW.toISOString(),
      filters,
    })
    expect(report.columns.map((column) => column.key)).toContain('revenue')
    expect(report.series?.map((series) => series.key)).toEqual([
      'funnel',
      'cycleTrend',
      'revenueTrend',
      'conversionByStage',
    ])
    expect(report.tables.funnel.rows).toHaveLength(10)
  })

  it('should expose the dataset caps that were hit', async () => {
    viewer(true, 'OWN')
    vi.mocked(loadSalesData).mockResolvedValue({
      cohort: [],
      stageEvents: [],
      closed: [],
      activity: [],
      sales: [],
      contractMonthly: [],
      replies: { leadReplies: [], agentReplies: [], firstResponses: [] },
      truncated: ['leads'],
    })

    expect(
      expectOk(await CrmReportSalesService.run('me', 'ws1', filters, NOW))
        .truncated,
    ).toEqual(['leads'])
  })

  it('should fail with a database error when a query throws', async () => {
    viewer(true, 'OWN')
    vi.mocked(loadSalesData).mockRejectedValue(new Error('boom'))

    expectErr(
      await CrmReportSalesService.run('me', 'ws1', filters, NOW),
      'DATABASE_ERROR',
    )
  })
})

describe('salesPerformanceReport', () => {
  it('should plug into the registry contract with (workspaceId, actorId, filters)', async () => {
    viewer(true, 'OWN')

    expect(salesPerformanceReport.id).toBe('sales-performance')
    const result = expectOk(
      await salesPerformanceReport.run('ws1', 'me', filters),
    )

    expect(result.id).toBe('sales-performance')
    expect(vi.mocked(assertModuleMember).mock.calls[0].slice(0, 2)).toEqual([
      'me',
      'ws1',
    ])
  })
})
