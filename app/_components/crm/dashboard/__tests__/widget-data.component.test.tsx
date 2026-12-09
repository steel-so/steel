import { describe, expect, it } from 'vitest'
import {
  aggregateChart,
  aggregateCompare,
  aggregateTotal,
  applyPeriod,
  dateBucketOf,
  filterOptionsOf,
  formatAggregate,
  formatCell,
  formatDays,
  formatDurationMinutes,
  integerTicks,
  passesFilters,
  periodStart,
  type Row,
  viewRows,
} from '@/app/_components/crm/dashboard/widget-data'
import {
  moduleOfBasePath,
  SOURCE_MODULE,
  sourceResource,
  sourcesForBasePath,
  VIEW_SOURCE_FIELDS,
  VIEW_SOURCE_LABELS,
} from '@/app/_components/crm/dashboard/widget-meta'
import {
  CHART_SOURCES,
  ChartConfigSchema,
  VIEW_SOURCES,
  ViewConfigSchema,
} from '@/src/schemas/crm-dashboard.schema'

const NOW = new Date(2026, 8, 22, 15, 0, 0)
const iso = (d: Date) => d.toISOString()
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000)

const chart = (input: Record<string, unknown>) =>
  ChartConfigSchema.parse({ source: 'sd-tickets', ...input })

const tickets: Row[] = [
  {
    id: 't1',
    priority: 'P1',
    resolutionMinutes: 30,
    slaResolutionMetPct: 100,
    isOpen: false,
    createdAt: iso(daysAgo(0)),
    resolvedAt: iso(daysAgo(0)),
  },
  {
    id: 't2',
    priority: 'P1',
    resolutionMinutes: 90,
    slaResolutionMetPct: 0,
    isOpen: false,
    createdAt: iso(daysAgo(2)),
    resolvedAt: iso(daysAgo(1)),
  },
  {
    id: 't3',
    priority: 'P2',
    resolutionMinutes: null,
    slaResolutionMetPct: null,
    isOpen: true,
    createdAt: iso(daysAgo(40)),
    resolvedAt: null,
  },
]

describe('aggregation modes', () => {
  it('averages numbers and ignores rows without a value (MTTR)', () => {
    const config = chart({
      chartType: 'aggregate',
      yField: 'resolutionMinutes',
      aggregation: 'avg',
    })
    expect(aggregateTotal(tickets, config, NOW)).toBe(60)
  })

  it('computes a compliance rate as the average of 0/100 flags', () => {
    const config = chart({
      chartType: 'aggregate',
      yField: 'slaResolutionMetPct',
      aggregation: 'avg',
    })
    expect(aggregateTotal(tickets, config, NOW)).toBe(50)
  })

  it('supports min, max, sum and explicit count', () => {
    const base = { chartType: 'aggregate', yField: 'resolutionMinutes' }
    expect(
      aggregateTotal(tickets, chart({ ...base, aggregation: 'min' })),
    ).toBe(30)
    expect(
      aggregateTotal(tickets, chart({ ...base, aggregation: 'max' })),
    ).toBe(90)
    expect(
      aggregateTotal(tickets, chart({ ...base, aggregation: 'sum' })),
    ).toBe(120)
    expect(
      aggregateTotal(tickets, chart({ ...base, aggregation: 'count' })),
    ).toBe(3)
  })

  it('returns 0 for avg/min/max without numbers and counts without a value field', () => {
    const empty = [{ id: 'x', resolutionMinutes: null }]
    for (const aggregation of ['avg', 'min', 'max'] as const) {
      expect(
        aggregateTotal(
          empty,
          chart({
            chartType: 'aggregate',
            yField: 'resolutionMinutes',
            aggregation,
          }),
        ),
      ).toBe(0)
    }
    expect(
      aggregateTotal(
        tickets,
        chart({ chartType: 'aggregate', aggregation: 'avg' }),
      ),
    ).toBe(3)
  })

  it('keeps the legacy auto mode (sum when numeric, count otherwise)', () => {
    expect(
      aggregateTotal(
        tickets,
        chart({ chartType: 'aggregate', yField: 'resolutionMinutes' }),
      ),
    ).toBe(120)
    expect(
      aggregateTotal(
        tickets,
        chart({ chartType: 'aggregate', yField: 'priority' }),
      ),
    ).toBe(3)
  })

  it('averages per category in a bar chart', () => {
    const data = aggregateChart(
      tickets,
      chart({
        chartType: 'vertical',
        xField: 'priority',
        yField: 'resolutionMinutes',
        aggregation: 'avg',
      }),
      NOW,
    )
    expect(data.categories).toEqual(['P1', 'P2'])
    expect(data.valueAt('P1', 'Total')).toBe(60)
    expect(data.valueAt('P2', 'Total')).toBe(0)
  })
})

describe('periods', () => {
  it('filters rows by the period on the chosen date field', () => {
    const today = chart({
      chartType: 'aggregate',
      period: 'today',
      periodField: 'resolvedAt',
    })
    expect(aggregateTotal(tickets, today, NOW)).toBe(1)
    const month = chart({ chartType: 'aggregate', period: 'month' })
    expect(aggregateTotal(tickets, month, NOW)).toBe(2)
  })

  it('computes the start of every period', () => {
    expect(periodStart('today', NOW).getHours()).toBe(0)
    expect(periodStart('7d', NOW).getTime()).toBe(daysAgo(7).getTime())
    expect(periodStart('30d', NOW).getTime()).toBe(daysAgo(30).getTime())
    expect(periodStart('90d', NOW).getTime()).toBe(daysAgo(90).getTime())
    expect(periodStart('month', NOW).getDate()).toBe(1)
    expect(periodStart('year', NOW).getMonth()).toBe(0)
  })

  it('skips rows without a valid date and keeps all rows without a period', () => {
    const rows = [{ createdAt: 'nope' }, { createdAt: null }, { createdAt: 5 }]
    expect(applyPeriod(rows, { period: '7d' }, NOW)).toEqual([])
    expect(applyPeriod(rows, {}, NOW)).toBe(rows)
    expect(
      applyPeriod(
        [{ date: iso(NOW) }],
        { period: '7d', source: 'socials' },
        NOW,
      ),
    ).toHaveLength(1)
  })
})

describe('date buckets', () => {
  it('groups by day in chronological order', () => {
    const rows = [
      { createdAt: iso(daysAgo(0)) },
      { createdAt: iso(daysAgo(2)) },
      { createdAt: iso(daysAgo(0)) },
    ]
    const data = aggregateChart(
      rows,
      chart({ chartType: 'line', xField: 'createdAt', dateBucket: 'day' }),
      NOW,
    )
    expect(data.categories).toHaveLength(2)
    expect(data.valueAt(data.categories[0], 'Total')).toBe(1)
    expect(data.valueAt(data.categories[1], 'Total')).toBe(2)
  })

  it('labels weeks from monday and months', () => {
    const week = dateBucketOf(iso(NOW), 'week')
    expect(week?.label.startsWith('Sem.')).toBe(true)
    expect(week?.key).toBe('2026-09-21')
    expect(dateBucketOf(iso(NOW), 'month')?.key).toBe('2026-09-01')
    expect(dateBucketOf('x', 'day')).toBeNull()
  })

  it('sorts bucketed categories by date when an x sort is set', () => {
    const rows = [
      { createdAt: iso(daysAgo(0)) },
      { createdAt: iso(daysAgo(40)) },
    ]
    const data = aggregateChart(
      rows,
      chart({
        chartType: 'vertical',
        xField: 'createdAt',
        dateBucket: 'month',
        xSort: 'desc',
      }),
      NOW,
    )
    expect(dateBucketOf(iso(NOW), 'month')?.label).toBe(data.categories[0])
  })

  it('splits series with groupBy (created × resolved)', () => {
    const events = [
      { flow: 'Criados', createdAt: iso(daysAgo(1)) },
      { flow: 'Resolvidos', createdAt: iso(daysAgo(1)) },
      { flow: 'Criados', createdAt: iso(daysAgo(1)) },
    ]
    const data = aggregateChart(
      events,
      chart({
        chartType: 'line',
        source: 'sd-ticket-events',
        xField: 'createdAt',
        dateBucket: 'day',
        groupBy: 'flow',
      }),
      NOW,
    )
    const day = data.categories[0]
    expect(data.valueAt(day, 'Criados')).toBe(2)
    expect(data.valueAt(day, 'Resolvidos')).toBe(1)
  })
})

describe('limits, sorting and compare', () => {
  it('keeps only the top N categories', () => {
    const rows = [
      { customer: 'A' },
      { customer: 'B' },
      { customer: 'B' },
      { customer: 'C' },
    ]
    const data = aggregateChart(
      rows,
      chart({
        chartType: 'horizontal',
        xField: 'customer',
        ySort: 'desc',
        limit: 1,
      }),
      NOW,
    )
    expect(data.categories).toEqual(['B'])
  })

  it('accumulates with the new aggregation engine', () => {
    const rows = [{ day: 'a' }, { day: 'b' }, { day: 'b' }]
    const data = aggregateChart(
      rows,
      chart({ chartType: 'line', xField: 'day', cumulative: true }),
      NOW,
    )
    expect(data.valueAt('b', 'Total')).toBe(3)
  })

  it('compares periods on a custom date field', () => {
    const config = chart({
      chartType: 'aggregate',
      compareRange: '7d',
      periodField: 'resolvedAt',
    })
    const result = aggregateCompare(
      [
        ...tickets,
        { id: 'old', resolvedAt: iso(daysAgo(10)) },
        { id: 'bad', resolvedAt: 'x' },
      ],
      config,
      NOW,
    )
    expect(result).toEqual({ current: 2, previous: 1, changePct: 100 })
  })

  it('formats integers, averages and fixed decimals in pt-BR', () => {
    expect(formatAggregate(1200, {})).toBe('1.200')
    expect(formatAggregate(12.345, { aggregation: 'avg' })).toBe('12,3')
    expect(formatAggregate(12, { decimals: 2 })).toBe('12,00')
    expect(formatAggregate(2.5, {})).toBe('2,5')
  })

  it('turns minutes into hours and days', () => {
    expect(formatDurationMinutes(0)).toBe('0min')
    expect(formatDurationMinutes(45)).toBe('45min')
    expect(formatDurationMinutes(60)).toBe('1h')
    expect(formatDurationMinutes(114.3)).toBe('1h 54min')
    expect(formatDurationMinutes(1439)).toBe('23h 59min')
    expect(formatDurationMinutes(1440)).toBe('1d')
    expect(formatDurationMinutes(21208)).toBe('14d 17h')
    expect(formatDurationMinutes(28763)).toBe('19d 23h')
    expect(formatAggregate(114.3, { valueFormat: 'duration' })).toBe('1h 54min')
    expect(formatCell('waitingMinutes', 1500)).toBe('1d 1h')
    expect(formatCell('ageHours', 30)).toBe('1d 6h')
    expect(formatCell('ageDays', 3)).toBe('3 dias')
    expect(formatCell('durationSeconds', 135)).toBe('2min 15s')
    expect(formatCell('resolutionRemainingMinutes', -65)).toBe('-1h 5min')
    expect(formatAggregate(90, { yField: 'resolutionHours' })).toBe('3d 18h')
    expect(
      formatAggregate(5, { yField: 'openMinutes', aggregation: 'count' }),
    ).toBe('5')
    expect(
      formatAggregate(90, { yField: 'openMinutes', valueFormat: 'number' }),
    ).toBe('90')
    expect(formatCell('unreadCount', 1500)).toBe('1500')
  })

  it('applies period, filters, sort and limit to a table', () => {
    const config = ViewConfigSchema.parse({
      source: 'sd-tickets',
      filters: [{ field: 'isOpen', operator: 'equals', value: 'false' }],
      sort: [{ field: 'resolutionMinutes', direction: 'desc' }],
      limit: 1,
      period: '30d',
    })
    expect(viewRows(tickets, config, NOW).map((r) => r.id)).toEqual(['t2'])
  })
})

describe('module sources', () => {
  it('offers only ServiceDesk sources to ServiceDesk dashboards', () => {
    expect(moduleOfBasePath('servicedesk')).toBe('SERVICE_DESK')
    expect(moduleOfBasePath('whatsapp')).toBe('COMMUNICATION')
    expect(moduleOfBasePath('crm')).toBe('CRM')
    expect(sourcesForBasePath(VIEW_SOURCES, 'servicedesk')).toEqual([
      'sd-tickets',
      'sd-ticket-costs',
      'sd-ticket-events',
      'sd-kb-articles',
    ])
    const crm = sourcesForBasePath(CHART_SOURCES, 'crm')
    expect(crm).toContain('socials')
    expect(crm).toContain('whatsapp-conversations')
    expect(crm).not.toContain('sd-tickets')
  })
})

describe('integerTicks', () => {
  const counts = (values: Record<string, number>) =>
    aggregateChart(
      Object.entries(values).flatMap(([status, n]) =>
        Array.from({ length: n }, () => ({ status })),
      ),
      chart({ chartType: 'vertical', xField: 'status' }),
    )

  it('marks whole numbers up to the highest count', () => {
    expect(integerTicks(counts({ a: 1, b: 3 }), false)).toEqual([0, 1, 2, 3])
    expect(integerTicks(counts({ a: 1 }), false)).toEqual([0, 1])
  })

  it('thins the marks out for large counts, keeping them whole', () => {
    expect(integerTicks(counts({ a: 12 }), false)).toEqual([0, 3, 6, 9, 12])
  })

  it('sums the series of stacked bars', () => {
    const rows = [
      { status: 'a', team: 'x' },
      { status: 'a', team: 'y' },
      { status: 'a', team: 'y' },
    ]
    const data = aggregateChart(
      rows,
      chart({ chartType: 'vertical', xField: 'status', groupBy: 'team' }),
    )
    expect(integerTicks(data, true)).toEqual([0, 1, 2, 3])
    expect(integerTicks(data, false)).toEqual([0, 1, 2])
  })

  it('leaves averages and sums with fractions to the chart', () => {
    const data = aggregateChart(
      [
        { status: 'a', value: 1 },
        { status: 'a', value: 2 },
      ],
      chart({
        chartType: 'vertical',
        xField: 'status',
        yField: 'value',
        aggregation: 'avg',
      }),
    )
    expect(integerTicks(data, false)).toBeNull()
  })
})

describe('aggregateChart series labels', () => {
  it('names an empty group-by value after its field', () => {
    const data = aggregateChart(
      [
        { source: 'Site', createdAt: '2025-12-20T10:00:00Z' },
        { source: null, createdAt: '2025-12-21T10:00:00Z' },
        { source: '', createdAt: '2025-12-21T11:00:00Z' },
      ],
      ChartConfigSchema.parse({
        source: 'leads',
        chartType: 'line',
        xField: 'createdAt',
        groupBy: 'source',
      }),
    )
    expect(data.seriesKeys).toEqual(['Site', 'Sem origem'])
    expect(data.seriesKeys).not.toContain('—')
  })
})

describe('sales-cycle fields', () => {
  const leadRows: Row[] = [
    { team: 'Inside', sellerResponseMinutes: 10, cycleDays: 4 },
    { team: 'Inside', sellerResponseMinutes: 130, cycleDays: null },
    { team: 'Field', sellerResponseMinutes: null, cycleDays: 10 },
  ]
  const leadChart = (input: Record<string, unknown>) =>
    ChartConfigSchema.parse({ source: 'leads', ...input })

  it('averages ignoring the leads without the duration', () => {
    const config = leadChart({
      chartType: 'aggregate',
      yField: 'sellerResponseMinutes',
      aggregation: 'avg',
    })
    const total = aggregateTotal(leadRows, config)
    expect(total).toBe(70)
    expect(formatAggregate(total, config)).toBe('1h 10min')
  })

  it('shows day-based cycles as durations and groups by team', () => {
    const config = leadChart({
      chartType: 'vertical',
      xField: 'team',
      yField: 'cycleDays',
      aggregation: 'avg',
    })
    const data = aggregateChart(leadRows, config)
    expect([...data.categories].sort()).toEqual(['Field', 'Inside'])
    expect(data.valueAt('Inside', 'Total')).toBe(4)
    expect(formatAggregate(10, config)).toBe('10 dias')
    expect(formatCell('cycleDays', 3)).toBe('3 dias')
    expect(formatCell('daysProposalToClose', 1.5)).toBe('1,5 dia')
    expect(formatCell('minutesToFirstContact', 130)).toBe('2h 10min')
    expect(formatCell('cycleDays', null)).toBe('—')
  })

  it('sums the monthly value of the active contracts (MRR)', () => {
    const contracts: Row[] = [
      { status: 'Ativo', isActive: true, monthlyValue: 1000 },
      { status: 'Ativo', isActive: true, monthlyValue: 500 },
      { status: 'Expirado', isActive: false, monthlyValue: 900 },
      { status: 'Ativo', isActive: true, monthlyValue: null },
    ]
    const config = ChartConfigSchema.parse({
      source: 'crm-contracts',
      chartType: 'aggregate',
      yField: 'monthlyValue',
      aggregation: 'sum',
    })
    for (const filter of [
      { field: 'isActive', operator: 'equals', value: 'true' },
      { field: 'isActive', operator: 'equals', value: 'Sim' },
      { field: 'status', operator: 'equals', value: 'Ativo' },
    ] as const) {
      expect(aggregateTotal(contracts, { ...config, filters: [filter] })).toBe(
        1500,
      )
    }
  })

  it('counts stage moves by destination stage', () => {
    const events: Row[] = [
      { toStage: 'Proposta enviada' },
      { toStage: 'Proposta enviada' },
      { toStage: 'Venda realizada' },
    ]
    const data = aggregateChart(
      events,
      ChartConfigSchema.parse({
        source: 'crm-lead-stage-events',
        chartType: 'vertical',
        xField: 'toStage',
        aggregation: 'count',
      }),
    )
    expect(data.valueAt('Proposta enviada', 'Total')).toBe(2)
    expect(data.valueAt('Venda realizada', 'Total')).toBe(1)
  })

  it('lists the new fields and the stage-event source for the CRM', () => {
    const keys = (source: 'leads' | 'opportunities' | 'crm-contracts') =>
      VIEW_SOURCE_FIELDS[source].map((field) => field.key)
    expect(keys('leads')).toEqual(
      expect.arrayContaining([
        'team',
        'firstContactAt',
        'minutesToFirstContact',
        'sellerResponseMinutes',
        'proposalSentAt',
        'daysFirstContactToProposal',
        'daysProposalToClose',
        'cycleDays',
        'daysToClose',
      ]),
    )
    expect(keys('opportunities')).toContain('team')
    expect(keys('crm-contracts')).toContain('monthlyValue')
    expect(VIEW_SOURCE_LABELS['crm-lead-stage-events']).toBe(
      'Histórico de etapas dos leads',
    )
    expect(SOURCE_MODULE['crm-lead-stage-events']).toBe('CRM')
    expect(VIEW_SOURCES).toContain('crm-lead-stage-events')
    expect(sourceResource('crm-lead-stage-events')).toBe(
      'crm/dashboards/sources/crm-lead-stage-events',
    )
    expect(sourceResource('leads')).toBe('crm/dashboards/sources/crm-leads')
    expect(sourceResource('opportunities')).toBe(
      'crm/dashboards/sources/crm-opportunities',
    )
  })
})

describe('empty categories', () => {
  it('names conversations without an assignee "Sem atendente", never "—"', () => {
    const data = aggregateChart(
      [
        { assignedUserId: 'u1' },
        { assignedUserId: null },
        { assignedUserId: null },
      ],
      ChartConfigSchema.parse({
        source: 'whatsapp-conversations',
        chartType: 'horizontal',
        xField: 'assignedUserId',
      }),
    )
    expect([...data.categories].sort()).toEqual(['Sem atendente', 'u1'])
    expect(data.valueAt('Sem atendente', 'Total')).toBe(2)
  })
})

describe('enum filters', () => {
  const lead = (extra: Row) => ({ id: 'l', ...extra })
  const filter = (field: string, operator: string, value: string) => [
    { field, operator, value } as never,
  ]

  it('matches the pt-BR label typed by hand as well as the raw value', () => {
    const won = lead({ closeResult: 'WON', temperature: 'HOT' })
    expect(passesFilters(won, filter('closeResult', 'contains', 'Ganha'))).toBe(
      true,
    )
    expect(passesFilters(won, filter('closeResult', 'equals', 'WON'))).toBe(
      true,
    )
    expect(passesFilters(won, filter('closeResult', 'equals', 'Perdida'))).toBe(
      false,
    )
    expect(passesFilters(won, filter('temperature', 'equals', 'Quente'))).toBe(
      true,
    )
    expect(
      passesFilters(won, filter('temperature', 'not_equals', 'quente')),
    ).toBe(false)
  })

  it('matches booleans by sim/não, with or without accent, and true/false', () => {
    const active = { isActive: true }
    expect(passesFilters(active, filter('isActive', 'equals', 'sim'))).toBe(
      true,
    )
    expect(passesFilters(active, filter('isActive', 'equals', 'Não'))).toBe(
      false,
    )
    expect(
      passesFilters({ isActive: false }, filter('isActive', 'equals', 'nao')),
    ).toBe(true)
    expect(passesFilters(active, filter('isActive', 'equals', 'true'))).toBe(
      true,
    )
  })

  it('offers the known options for enum-like fields only', () => {
    expect(filterOptionsOf('leads', 'closeResult')).toEqual([
      { value: 'WON', label: 'Ganha' },
      { value: 'LOST', label: 'Perdida' },
    ])
    expect(filterOptionsOf('crm-contracts', 'isActive')).toEqual([
      { value: 'true', label: 'Sim' },
      { value: 'false', label: 'Não' },
    ])
    expect(
      filterOptionsOf('leads', 'temperature')?.map((o) => o.label),
    ).toEqual(['Frio', 'Morno', 'Quente', 'Qualificado'])
    expect(
      filterOptionsOf('whatsapp-conversations', 'status')?.map((o) => o.label),
    ).toContain('Em atendimento')
    expect(filterOptionsOf('leads', 'name')).toBeNull()
  })

  it('applies the label match to the operands of a calculated indicator', () => {
    const rows = [{ closeResult: 'WON' }, { closeResult: 'LOST' }]
    const config = chart({
      source: 'leads',
      chartType: 'aggregate',
      filters: [{ field: 'closeResult', operator: 'equals', value: 'Ganha' }],
    })
    expect(aggregateTotal(rows, config, NOW)).toBe(1)
  })
})

describe('chart rows without a date', () => {
  it('drops rows with an empty date on a date-bucketed x axis', () => {
    const rows = [
      { closedAt: iso(daysAgo(1)), closeResult: 'WON' },
      { closedAt: null, closeResult: null },
      { closedAt: '', closeResult: 'LOST' },
    ]
    const data = aggregateChart(
      rows,
      ChartConfigSchema.parse({
        source: 'leads',
        chartType: 'line',
        xField: 'closedAt',
        dateBucket: 'day',
        groupBy: 'closeResult',
      }),
      NOW,
      {
        closeResult: new Map([
          ['WON', 'Ganha'],
          ['LOST', 'Perdida'],
        ]),
      },
    )
    expect(data.categories).toHaveLength(1)
    expect(data.categories).not.toContain('Sem fechado em')
    expect(data.seriesKeys).toEqual(['Ganha'])
  })
})

describe('day-based durations', () => {
  it('shows days, hours below one day and never "0min" for a fraction', () => {
    expect(formatDays(3)).toBe('3 dias')
    expect(formatDays(1)).toBe('1 dia')
    expect(formatDays(1.5)).toBe('1,5 dia')
    expect(formatDays(5 / 24)).toBe('5h')
    expect(formatDays(0.4)).toBe('10h')
    expect(formatDays(0.0005)).toBe('1min')
    expect(formatDays(0)).toBe('0 dias')
    expect(formatDays(-2)).toBe('-2 dias')
  })

  it('formats every day-based field as days, in cells and tiles', () => {
    for (const field of [
      'cycleDays',
      'daysToClose',
      'daysFirstContactToProposal',
      'daysProposalToClose',
      'durationDays',
      'daysToEnd',
      'ageDays',
    ]) {
      expect(formatCell(field, 3)).toBe('3 dias')
      expect(formatCell(field, 0.2)).toBe('5h')
      expect(formatAggregate(0.2, { yField: field })).toBe('5h')
      expect(formatAggregate(4, { yField: field, aggregation: 'avg' })).toBe(
        '4 dias',
      )
    }
  })
})

describe('source list', () => {
  it('lists a source label once, keeping the one of the dashboard module', () => {
    const crm = sourcesForBasePath(CHART_SOURCES, 'crm')
    const labels = crm.map((source) => VIEW_SOURCE_LABELS[source as never])
    expect(new Set(labels).size).toBe(labels.length)
    expect(crm).toContain('crm-charges')
    expect(crm).not.toContain('whatsapp-charges')
    const wa = sourcesForBasePath(CHART_SOURCES, 'whatsapp')
    expect(wa).toContain('whatsapp-charges')
    expect(wa).not.toContain('crm-charges')
  })
})
