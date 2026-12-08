import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden } from '@/src/errors'
import type { ReportResult } from '@/src/lib/crm-reports/types'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/lib/crm-reports/campaigns/report')
vi.mock('../crm-report-sales.service')
vi.mock('../authz')

import { buildCampaignsReport } from '@/src/lib/crm-reports/campaigns/report'
import { assertModuleMember } from '../authz'
import { CrmDashboardReportMetricsService as Service } from '../crm-dashboard-report-metrics.service'
import { CrmReportSalesService } from '../crm-report-sales.service'

const campaigns = vi.mocked(buildCampaignsReport)
const sales = vi.mocked(CrmReportSalesService)
const authz = vi.mocked(assertModuleMember)

/** Wednesday 14/10/2026, noon in São Paulo. */
const NOW = new Date('2026-10-14T15:00:00.000Z')
const FILTERS = { from: new Date('2026-09-15'), to: new Date('2026-10-14') }

function report(overrides: Partial<ReportResult> = {}): ReportResult {
  return {
    id: 'campaigns',
    title: 'Campanhas',
    generatedAt: NOW.toISOString(),
    filters: FILTERS,
    kpis: [
      { key: 'sent', label: 'Enviados', value: 120, format: 'int' },
      {
        key: 'conversionLeads',
        label: 'Conversão (vendas/leads)',
        value: 0.25,
        format: 'percent',
        hint: 'vendas ÷ leads',
      },
    ],
    columns: [
      { key: 'delivered', label: 'Entregues', format: 'int' },
      { key: 'costPerSale', label: 'Custo por venda', format: 'currency' },
    ],
    rows: [{ isTotal: true, delivered: 100, costPerSale: null }],
    series: [
      {
        key: 'funnel',
        label: 'Funil',
        format: 'int',
        points: [{ label: 'Enviados', value: 120 }],
      },
    ],
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  authz.mockResolvedValue(ok({ isPrivileged: false } as never))
  campaigns.mockResolvedValue(ok(report()))
})

describe('report-kpis', () => {
  it('returns the chosen KPIs, from the report KPIs or its total row', async () => {
    const metric = expectOk(
      await Service.compute(
        'ws1',
        {
          kind: 'report-kpis',
          report: 'campaigns',
          metrics: ['sent', 'delivered', 'conversionLeads', 'costPerSale'],
        },
        NOW,
      ),
    )

    expect(metric).toMatchObject({ kind: 'report-kpis', report: 'campaigns' })
    if (metric.kind !== 'report-kpis') throw new Error('kind')
    expect(metric.kpis).toEqual([
      { key: 'sent', label: 'Enviados', value: 120, format: 'int', hint: null },
      {
        key: 'delivered',
        label: 'Entregues',
        value: 100,
        format: 'int',
        hint: null,
      },
      {
        key: 'conversionLeads',
        label: 'Conversão (vendas/leads)',
        value: 0.25,
        format: 'percent',
        hint: 'vendas ÷ leads',
      },
      {
        key: 'costPerSale',
        label: 'Custo por venda',
        value: null,
        format: 'currency',
        hint: null,
      },
    ])
  })

  it('counts zero for table-only integer KPIs when the report is empty', async () => {
    campaigns.mockResolvedValue(ok(report({ rows: [] })))

    const metric = expectOk(
      await Service.compute(
        'ws1',
        { kind: 'report-kpis', report: 'campaigns', metrics: ['delivered'] },
        NOW,
      ),
    )

    if (metric.kind !== 'report-kpis') throw new Error('kind')
    expect(metric.kpis[0]).toMatchObject({ key: 'delivered', value: 0 })
  })

  it('skips unknown keys and defaults to every KPI of the report', async () => {
    const some = expectOk(
      await Service.compute(
        'ws1',
        { kind: 'report-kpis', report: 'campaigns', metrics: ['nope', 'sent'] },
        NOW,
      ),
    )
    if (some.kind !== 'report-kpis') throw new Error('kind')
    expect(some.kpis.map((kpi) => kpi.key)).toEqual(['sent'])

    const all = expectOk(
      await Service.compute(
        'ws1',
        { kind: 'report-kpis', report: 'campaigns' },
        NOW,
      ),
    )
    if (all.kind !== 'report-kpis') throw new Error('kind')
    expect(all.kpis.map((kpi) => kpi.key)).toEqual(
      expect.arrayContaining(['sent', 'delivered', 'conversionLeads']),
    )
  })

  it('resolves the period preset (default 30 days) to the report filters', async () => {
    await Service.compute(
      'ws1',
      { kind: 'report-kpis', report: 'campaigns', reportPeriod: '7d' },
      NOW,
    )
    const [, filters] = campaigns.mock.calls[0]
    expect(filters.to.getTime() - filters.from.getTime()).toBeLessThan(
      7 * 86_400_000,
    )
    expect(filters.to.getTime()).toBeGreaterThanOrEqual(NOW.getTime())

    await Service.compute(
      'ws1',
      { kind: 'report-kpis', report: 'campaigns' },
      NOW,
    )
    const [, defaults] = campaigns.mock.calls[1]
    expect(defaults.to.getTime() - defaults.from.getTime()).toBeGreaterThan(
      29 * 86_400_000,
    )
  })
})

describe('report-series', () => {
  it('returns the series of the report by key', async () => {
    const metric = expectOk(
      await Service.compute(
        'ws1',
        { kind: 'report-series', report: 'campaigns', series: 'funnel' },
        NOW,
      ),
    )
    if (metric.kind !== 'report-series') throw new Error('kind')
    expect(metric.series?.points).toEqual([{ label: 'Enviados', value: 120 }])
  })

  it('returns null for an unknown series', async () => {
    const metric = expectOk(
      await Service.compute(
        'ws1',
        { kind: 'report-series', report: 'campaigns', series: 'nope' },
        NOW,
      ),
    )
    if (metric.kind !== 'report-series') throw new Error('kind')
    expect(metric.series).toBeNull()
  })

  it('derives per-user and per-team rankings from the sales tables', async () => {
    const result = {
      ...report({ id: 'sales-performance', title: 'Desempenho comercial' }),
      tables: {
        individual: {
          columns: [],
          rows: [
            { name: 'Ana', revenue: 5000, sales: 2, goalAttainment: 1.2 },
            { name: 'Bruno', revenue: 9000, sales: 0, goalAttainment: null },
            { name: 'Caio', revenue: 0, sales: 0, goalAttainment: 0 },
          ],
        },
        team: {
          columns: [],
          rows: [{ name: 'Time A', revenue: 14000, goalAttainment: 0.8 }],
        },
        funnel: { columns: [], rows: [] },
      },
    }
    sales.runForWorkspace.mockResolvedValue(ok(result as never))

    const pick = async (series: string) => {
      const metric = expectOk(
        await Service.compute(
          'ws1',
          { kind: 'report-series', report: 'sales-performance', series },
          NOW,
        ),
      )
      if (metric.kind !== 'report-series') throw new Error('kind')
      return metric.series
    }

    expect((await pick('revenueByUser'))?.points).toEqual([
      { label: 'Bruno', value: 9000 },
      { label: 'Ana', value: 5000 },
    ])
    expect((await pick('salesByUser'))?.points).toEqual([
      { label: 'Ana', value: 2 },
    ])
    expect(await pick('goalAttainmentByUser')).toMatchObject({
      format: 'percent',
      points: [{ label: 'Ana', value: 1.2 }],
    })
    expect((await pick('revenueByTeam'))?.points).toEqual([
      { label: 'Time A', value: 14000 },
    ])
    expect((await pick('goalAttainmentByTeam'))?.points).toEqual([
      { label: 'Time A', value: 0.8 },
    ])
  })
})

describe('access', () => {
  it('uses the report visibility rules for a signed-in viewer', async () => {
    sales.run.mockResolvedValue(ok(report() as never))

    expectOk(
      await Service.compute(
        'ws1',
        { kind: 'report-kpis', report: 'sales-performance' },
        NOW,
        'u1',
      ),
    )

    expect(authz).toHaveBeenCalledWith('u1', 'ws1', 'CRM', {
      resource: 'reports',
      action: 'VIEW',
    })
    expect(sales.run).toHaveBeenCalledWith('u1', 'ws1', expect.anything(), NOW)
    expect(sales.runForWorkspace).not.toHaveBeenCalled()
  })

  it('denies a viewer without access to reports', async () => {
    authz.mockResolvedValue(err(forbidden()))

    expectErr(
      await Service.compute(
        'ws1',
        { kind: 'report-kpis', report: 'campaigns' },
        NOW,
        'u1',
      ),
    )
    expect(campaigns).not.toHaveBeenCalled()
  })

  it('skips the member check for the TV and sees the whole team', async () => {
    sales.runForWorkspace.mockResolvedValue(ok(report() as never))

    expectOk(
      await Service.compute(
        'ws1',
        { kind: 'report-kpis', report: 'sales-performance' },
        NOW,
      ),
    )

    expect(authz).not.toHaveBeenCalled()
    expect(sales.runForWorkspace).toHaveBeenCalled()
  })

  it('propagates a report failure', async () => {
    campaigns.mockResolvedValue(err(databaseError('boom')))

    expectErr(
      await Service.compute(
        'ws1',
        { kind: 'report-kpis', report: 'campaigns' },
        NOW,
      ),
    )
  })
})
