import { beforeEach, describe, expect, it } from 'vitest'
import { loadFilterOptions } from '@/app/_components/crm/dashboard/dashboard-filter-options'
import {
  type ActiveDashboardFilter,
  activeFiltersOf,
  applyDashboardFilters,
  fieldChoicesOf,
  mostRestrictivePeriod,
  optionsFromLabels,
  readFilterValues,
  withFilterValue,
  withoutFilterValues,
} from '@/app/_components/crm/dashboard/dashboard-filters'
import { clearDashboardRowsCache } from '@/app/_components/crm/dashboard/use-dashboard-rows'
import {
  refLabelsOf,
  viewRows,
} from '@/app/_components/crm/dashboard/widget-data'
import { mockFetch } from '@/src/__tests__/component-utils'
import { clearDashboardLookupsCache } from '@/src/hooks/use-dashboard-lookups'
import {
  ChartConfigSchema,
  type DashboardFilter,
  ViewConfigSchema,
} from '@/src/schemas/crm-dashboard.schema'

const NOW = new Date('2026-10-15T12:00:00.000Z')

const CAMPAIGN: DashboardFilter = {
  kind: 'field',
  key: 'campaign',
  field: 'campaign',
  label: 'Campanha',
}
const SELLER: DashboardFilter = {
  kind: 'field',
  key: 'ownerId',
  field: 'ownerId',
  label: 'Vendedor',
}
const PERIOD: DashboardFilter = {
  kind: 'period',
  key: 'period',
  label: 'Período',
}

function active(filter: DashboardFilter, value: string): ActiveDashboardFilter {
  return { filter, value }
}

const chart = (over: Record<string, unknown>) => ({
  type: 'CHART',
  config: ChartConfigSchema.parse({ chartType: 'vertical', ...over }),
})
const view = (over: Record<string, unknown>) => ({
  type: 'VIEW',
  config: ViewConfigSchema.parse(over),
})

describe('applyDashboardFilters: field filters', () => {
  it('adds an equals filter to a widget whose source has the field', () => {
    const widget = chart({ source: 'leads', xField: 'stage' })
    const result = applyDashboardFilters(
      widget,
      [active(CAMPAIGN, 'Black Friday')],
      NOW,
    )
    expect(result.notApplied).toEqual([])
    expect((result.config as { filters: unknown[] }).filters).toEqual([
      { field: 'campaign', operator: 'equals', value: 'Black Friday' },
    ])
  })

  it('keeps the widget own filters and leaves the original untouched', () => {
    const widget = view({
      source: 'leads',
      filters: [{ field: 'stage', operator: 'equals', value: 'WON' }],
    })
    const result = applyDashboardFilters(widget, [active(CAMPAIGN, 'X')], NOW)
    expect((result.config as { filters: unknown[] }).filters).toHaveLength(2)
    expect(widget.config.filters).toHaveLength(1)
  })

  it('ignores the filter on widgets whose source lacks the field', () => {
    const widget = view({ source: 'tasks' })
    const result = applyDashboardFilters(widget, [active(CAMPAIGN, 'X')], NOW)
    expect((result.config as { filters?: unknown[] }).filters ?? []).toEqual([])
    expect(result.notApplied).toEqual([CAMPAIGN])
  })

  it('maps the seller to the owner key of each source', () => {
    const contracts = applyDashboardFilters(
      view({ source: 'crm-contracts' }),
      [active(SELLER, 'Ana')],
      NOW,
    )
    expect((contracts.config as { filters: unknown[] }).filters).toEqual([
      { field: 'owner', operator: 'equals', value: 'Ana' },
    ])
    const tasks = applyDashboardFilters(
      view({ source: 'tasks' }),
      [active(SELLER, 'Ana')],
      NOW,
    )
    expect((tasks.config as { filters: unknown[] }).filters).toEqual([
      { field: 'assigneeId', operator: 'equals', value: 'Ana' },
    ])
  })

  it('matches the pt-BR label of an enum and the name of an id', () => {
    const temperature: DashboardFilter = {
      kind: 'field',
      key: 'temperature',
      field: 'temperature',
      label: 'Temperatura',
    }
    const result = applyDashboardFilters(
      view({ source: 'leads' }),
      [active(temperature, 'Quente'), active(SELLER, 'Ana Souza')],
      NOW,
    )
    const rows = [
      { id: '1', temperature: 'HOT', ownerId: 'u1' },
      { id: '2', temperature: 'COLD', ownerId: 'u1' },
      { id: '3', temperature: 'HOT', ownerId: 'u2' },
    ]
    const labels = refLabelsOf({
      pipelines: [],
      stages: [],
      users: [
        { id: 'u1', name: 'Ana Souza', image: null },
        { id: 'u2', name: 'Bia', image: null },
      ],
    })
    const kept = viewRows(
      rows,
      result.config as ReturnType<typeof ViewConfigSchema.parse>,
      NOW,
      labels,
    )
    expect(kept.map((row) => row.id)).toEqual(['1'])
  })

  it('also matches the elements of a list value such as the product', () => {
    const product: DashboardFilter = {
      kind: 'field',
      key: 'product',
      field: 'product',
      label: 'Produto',
    }
    const result = applyDashboardFilters(
      view({ source: 'opportunities' }),
      [active(product, 'Plano Pro')],
      NOW,
    )
    const rows = [
      { id: '1', product: ['Plano Pro', 'Setup'] },
      { id: '2', product: ['Plano Basic'] },
    ]
    const kept = viewRows(
      rows,
      result.config as ReturnType<typeof ViewConfigSchema.parse>,
      NOW,
    )
    expect(kept.map((row) => row.id)).toEqual(['1'])
  })
})

describe('applyDashboardFilters: period', () => {
  const periodOf = (config: unknown) => (config as { period?: string }).period

  it('uses the filter period when the widget has none', () => {
    const result = applyDashboardFilters(
      chart({ source: 'leads', xField: 'stage' }),
      [active(PERIOD, '30d')],
      NOW,
    )
    expect(periodOf(result.config)).toBe('30d')
  })

  it('keeps the widget period when it is narrower', () => {
    const result = applyDashboardFilters(
      chart({ source: 'leads', period: 'today' }),
      [active(PERIOD, '30d')],
      NOW,
    )
    expect(periodOf(result.config)).toBe('today')
  })

  it('narrows a wider widget period to the filter period', () => {
    const result = applyDashboardFilters(
      chart({ source: 'leads', period: '90d' }),
      [active(PERIOD, '7d')],
      NOW,
    )
    expect(periodOf(result.config)).toBe('7d')
  })

  it('compares windows by their start', () => {
    expect(mostRestrictivePeriod(undefined, 'year', NOW)).toBe('year')
    expect(mostRestrictivePeriod('month', 'year', NOW)).toBe('month')
    expect(mostRestrictivePeriod('year', 'today', NOW)).toBe('today')
    expect(mostRestrictivePeriod('7d', '7d', NOW)).toBe('7d')
  })

  it('applies to the own date field of the widget, default or chosen', () => {
    const own = applyDashboardFilters(
      view({ source: 'leads', periodField: 'closedAt' }),
      [active(PERIOD, '7d')],
      NOW,
    )
    expect((own.config as { periodField?: string }).periodField).toBe(
      'closedAt',
    )
    const byAxis = applyDashboardFilters(
      chart({ source: 'leads', xField: 'closedAt' }),
      [active(PERIOD, '7d')],
      NOW,
    )
    expect((byAxis.config as { periodField?: string }).periodField).toBe(
      'closedAt',
    )
    const plain = applyDashboardFilters(
      view({ source: 'leads' }),
      [active(PERIOD, '7d')],
      NOW,
    )
    expect((plain.config as { periodField?: string }).periodField).toBe(
      undefined,
    )
  })

  it('does not apply to a comparison widget, which has its own window', () => {
    const result = applyDashboardFilters(
      chart({ chartType: 'aggregate', source: 'leads', compareRange: '7d' }),
      [active(PERIOD, '30d')],
      NOW,
    )
    expect(periodOf(result.config)).toBeUndefined()
    expect(result.notApplied).toEqual([PERIOD])
  })
})

describe('applyDashboardFilters: other widgets', () => {
  const metric = (source: string, over: Record<string, unknown> = {}) => ({
    kind: 'metric',
    source,
    aggregation: 'count',
    ...over,
  })
  const calculated = (a: unknown, b: unknown) =>
    chart({
      chartType: 'calculated',
      calculated: { operation: 'divide', a, b },
    })

  it('merges the filters into both operands of a calculated indicator', () => {
    const widget = calculated(
      metric('leads', {
        filters: [{ field: 'stage', operator: 'equals', value: 'WON' }],
      }),
      metric('leads'),
    )
    const result = applyDashboardFilters(
      widget,
      [active(CAMPAIGN, 'X'), active(PERIOD, '30d')],
      NOW,
    )
    const config = result.config as {
      calculated: {
        a: { filters: unknown[]; period?: string }
        b: { filters: unknown[]; period?: string }
      }
    }
    expect(config.calculated.a.filters).toHaveLength(2)
    expect(config.calculated.b.filters).toEqual([
      { field: 'campaign', operator: 'equals', value: 'X' },
    ])
    expect(config.calculated.a.period).toBe('30d')
    expect(config.calculated.b.period).toBe('30d')
    expect(result.notApplied).toEqual([])
  })

  it('flags the filter when one operand source lacks the field', () => {
    const result = applyDashboardFilters(
      calculated(metric('leads'), metric('tasks')),
      [active(CAMPAIGN, 'X')],
      NOW,
    )
    const config = result.config as {
      calculated: { a: { filters: unknown[] }; b: { filters: unknown[] } }
    }
    expect(config.calculated.a.filters).toHaveLength(1)
    expect(config.calculated.b.filters).toHaveLength(0)
    expect(result.notApplied).toEqual([CAMPAIGN])
  })

  it('leaves a manual operand alone and does not flag it', () => {
    const result = applyDashboardFilters(
      calculated(metric('leads'), { kind: 'manual', value: 1000 }),
      [active(CAMPAIGN, 'X')],
      NOW,
    )
    const config = result.config as {
      calculated: { b: { kind: string; value: number } }
    }
    expect(config.calculated.b).toEqual({ kind: 'manual', value: 1000 })
    expect(result.notApplied).toEqual([])
  })

  it('does not apply to sales, text or iframe widgets', () => {
    const sales = applyDashboardFilters(
      { type: 'SALES', config: { kind: 'goal' } },
      [active(CAMPAIGN, 'X')],
      NOW,
    )
    expect(sales.notApplied).toEqual([CAMPAIGN])
    const text = applyDashboardFilters(
      { type: 'RICH_TEXT', config: { html: '' } },
      [active(CAMPAIGN, 'X')],
      NOW,
    )
    expect(text.notApplied).toEqual([])
  })

  it('returns the same config when no filter is active', () => {
    const widget = view({ source: 'leads' })
    expect(applyDashboardFilters(widget, [], NOW).config).toBe(widget.config)
  })
})

describe('filter values in the URL', () => {
  const filters = [PERIOD, CAMPAIGN]

  it('reads only valid values of the dashboard filters', () => {
    const params = new URLSearchParams(
      'f_period=30d&f_campaign=Black%20Friday&f_other=x',
    )
    expect(readFilterValues(filters, params)).toEqual({
      period: '30d',
      campaign: 'Black Friday',
    })
    expect(
      readFilterValues(filters, new URLSearchParams('f_period=forever')),
    ).toEqual({})
  })

  it('sets and clears values without touching other parameters', () => {
    const set = withFilterValue(new URLSearchParams('tab=2'), 'campaign', 'A&B')
    expect(set.get('tab')).toBe('2')
    expect(set.get('f_campaign')).toBe('A&B')
    expect(withFilterValue(set, 'campaign', '').has('f_campaign')).toBe(false)
    const cleared = withoutFilterValues(
      new URLSearchParams('tab=2&f_period=7d&f_campaign=A'),
      filters,
    )
    expect(cleared.toString()).toBe('tab=2')
  })

  it('lists only the active filters', () => {
    expect(activeFiltersOf(filters, { campaign: 'A', period: '' })).toEqual([
      active(CAMPAIGN, 'A'),
    ])
  })
})

describe('filter options', () => {
  it('sorts, de-duplicates and caps at 200', () => {
    expect(
      optionsFromLabels(['b', 'á', 'b', '', 'a']).map((o) => o.label),
    ).toEqual(['a', 'á', 'b'])
    const many = Array.from({ length: 300 }, (_, i) => `v${i}`)
    expect(optionsFromLabels(many)).toHaveLength(200)
  })

  it('offers the fields of the sources of the dashboard, without dates', () => {
    const keys = fieldChoicesOf([view({ source: 'leads' })]).map((f) => f.key)
    expect(keys).toContain('campaign')
    expect(keys).not.toContain('closedAt')
    expect(fieldChoicesOf([{ type: 'RICH_TEXT', config: {} }])).toEqual([])
  })
})

describe('loadFilterOptions', () => {
  beforeEach(() => {
    clearDashboardRowsCache()
    clearDashboardLookupsCache()
  })

  it('collects distinct pt-BR values from the rows of the widget sources', async () => {
    const spy = mockFetch([
      {
        match: 'crm/dashboards/lookups',
        data: {
          pipelines: [],
          stages: [],
          users: [{ id: 'u1', name: 'Ana Souza', image: null }],
        },
      },
      {
        match: 'crm/dashboards/sources/crm-leads',
        data: [
          { id: '1', campaign: 'Verão', temperature: 'HOT', ownerId: 'u1' },
          {
            id: '2',
            campaign: 'Black Friday',
            temperature: 'COLD',
            ownerId: 'u1',
          },
          { id: '3', campaign: 'Verão', temperature: null, ownerId: 'gone' },
        ],
      },
    ])
    const filters: DashboardFilter[] = [
      CAMPAIGN,
      SELLER,
      {
        kind: 'field',
        key: 'temperature',
        field: 'temperature',
        label: 'Temperatura',
      },
    ]
    const options = await loadFilterOptions(
      'ws1',
      [view({ source: 'leads' }), chart({ source: 'leads', xField: 'stage' })],
      filters,
    )
    expect(options.campaign.map((o) => o.label)).toEqual([
      'Black Friday',
      'Verão',
    ])
    expect(options.ownerId.map((o) => o.label)).toEqual(['Ana Souza', 'gone'])
    expect(options.temperature.map((o) => o.label)).toEqual(['Frio', 'Quente'])
    const rowCalls = spy.mock.calls.filter(([url]) =>
      String(url).includes('sources/crm-leads'),
    )
    expect(rowCalls).toHaveLength(1)
  })

  it('has no options for a field no widget source has', async () => {
    mockFetch([{ match: 'crm/tasks', data: [{ id: 't1', title: 'x' }] }])
    const options = await loadFilterOptions(
      'ws1',
      [view({ source: 'tasks' })],
      [CAMPAIGN],
    )
    expect(options.campaign).toEqual([])
  })
})
