import { periodStart } from '@/app/_components/crm/dashboard/widget-data'
import { VIEW_SOURCE_FIELDS } from '@/app/_components/crm/dashboard/widget-meta'
import {
  type CalculatedConfig,
  type ChartConfig,
  type ChartSource,
  DASHBOARD_FILTER_PERIODS,
  type DashboardFilter,
  type Period,
  type ViewConfig,
  type ViewSource,
} from '@/src/schemas/crm-dashboard.schema'

export type DashboardFilterValues = Record<string, string>

export type ActiveDashboardFilter = {
  filter: DashboardFilter
  value: string
}

const PARAM_PREFIX = 'f_'
const MAX_FIELD_VALUE_LENGTH = 200

export function filterParamName(key: string): string {
  return `${PARAM_PREFIX}${key}`
}

function isFilterPeriod(value: string): value is Period {
  return (DASHBOARD_FILTER_PERIODS as readonly string[]).includes(value)
}

function isValidValue(filter: DashboardFilter, value: string): boolean {
  if (filter.kind === 'period') return isFilterPeriod(value)
  return value.length > 0 && value.length <= MAX_FIELD_VALUE_LENGTH
}

/** The filter values in the URL; unknown filters and invalid values drop out. */
export function readFilterValues(
  filters: DashboardFilter[],
  params: Pick<URLSearchParams, 'get'>,
): DashboardFilterValues {
  const values: DashboardFilterValues = {}
  for (const filter of filters) {
    const value = params.get(filterParamName(filter.key))
    if (value !== null && isValidValue(filter, value)) {
      values[filter.key] = value
    }
  }
  return values
}

/** New query string with one filter set (empty value = cleared). */
export function withFilterValue(
  params: Pick<URLSearchParams, 'toString'>,
  key: string,
  value: string,
): URLSearchParams {
  const next = new URLSearchParams(params.toString())
  if (value) next.set(filterParamName(key), value)
  else next.delete(filterParamName(key))
  return next
}

/** New query string without any of the dashboard's filters. */
export function withoutFilterValues(
  params: Pick<URLSearchParams, 'toString'>,
  filters: DashboardFilter[],
): URLSearchParams {
  const next = new URLSearchParams(params.toString())
  for (const filter of filters) next.delete(filterParamName(filter.key))
  return next
}

export function activeFiltersOf(
  filters: DashboardFilter[],
  values: DashboardFilterValues,
): ActiveDashboardFilter[] {
  return filters.flatMap((filter) => {
    const value = values[filter.key]
    return value && isValidValue(filter, value) ? [{ filter, value }] : []
  })
}

/**
 * The window that starts later wins: the dashboard filter narrows a widget's
 * own period, and never widens it.
 */
export function mostRestrictivePeriod(
  widgetPeriod: Period | undefined,
  filterPeriod: Period,
  now: Date = new Date(),
): Period {
  if (!widgetPeriod) return filterPeriod
  return periodStart(filterPeriod, now).getTime() >
    periodStart(widgetPeriod, now).getTime()
    ? filterPeriod
    : widgetPeriod
}

/** Other keys that hold the same thing in sources named differently. */
const FIELD_ALIASES: Record<string, string[]> = {
  ownerId: ['owner', 'assigneeId'],
  company: ['companyName'],
}

/** The key of `field` in the source's rows, `null` when it has none. */
export function resolveSourceField(
  source: ChartSource | ViewSource,
  field: string,
): string | null {
  const keys = (VIEW_SOURCE_FIELDS[source as ViewSource] ?? []).map(
    (item) => item.key,
  )
  return (
    [field, ...(FIELD_ALIASES[field] ?? [])].find((key) =>
      keys.includes(key),
    ) ?? null
  )
}

export function sourceHasField(
  source: ChartSource | ViewSource,
  field: string,
): boolean {
  return resolveSourceField(source, field) !== null
}

const DATE_FIELD = /(At|Date)$/

type Windowed = {
  source: ChartSource | ViewSource
  filters?: ViewConfig['filters']
  period?: Period
  periodField?: string
  xField?: string
}

/** Merges the active filters into one source's filters and period. */
function mergeIntoSource<T extends Windowed>(
  target: T,
  active: ActiveDashboardFilter[],
  now: Date,
  periodApplies = true,
): { merged: T; notApplied: DashboardFilter[] } {
  const filters: ViewConfig['filters'] = [...(target.filters ?? [])]
  let period: Period | undefined = target.period
  const notApplied: DashboardFilter[] = []
  for (const { filter, value } of active) {
    if (filter.kind === 'period') {
      if (!periodApplies) {
        notApplied.push(filter)
        continue
      }
      period = mostRestrictivePeriod(period, value as Period, now)
    } else {
      const field = resolveSourceField(target.source, filter.field)
      if (field) filters.push({ field, operator: 'equals', value })
      else notApplied.push(filter)
    }
  }
  const periodField =
    target.periodField ||
    (period !== target.period && target.xField && DATE_FIELD.test(target.xField)
      ? target.xField
      : undefined)
  return {
    merged: { ...target, filters, period, periodField },
    notApplied,
  }
}

function mergeIntoCalculated(
  config: ChartConfig,
  calculated: CalculatedConfig,
  active: ActiveDashboardFilter[],
  now: Date,
): { config: ChartConfig; notApplied: DashboardFilter[] } {
  const skipped = new Map<string, DashboardFilter>()
  let metricOperands = 0
  const operand = (side: CalculatedConfig['a']): CalculatedConfig['a'] => {
    if (side.kind === 'manual') return side
    metricOperands += 1
    const { merged, notApplied } = mergeIntoSource(side, active, now)
    for (const filter of notApplied) skipped.set(filter.key, filter)
    return merged
  }
  const a = operand(calculated.a)
  const b = operand(calculated.b)
  return {
    config: { ...config, calculated: { ...calculated, a, b } },
    notApplied:
      metricOperands === 0
        ? active.map((item) => item.filter)
        : [...skipped.values()],
  }
}

/**
 * The widget config the viewer sees: the widget's own filters and period
 * plus the active dashboard filters, merged before any aggregation. A filter
 * the widget cannot honour (its source lacks the field) is returned in
 * `notApplied` and leaves the config alone.
 */
export function applyDashboardFilters(
  widget: { type: string; config: unknown },
  active: ActiveDashboardFilter[],
  now: Date = new Date(),
): { config: unknown; notApplied: DashboardFilter[] } {
  if (active.length === 0) return { config: widget.config, notApplied: [] }

  if (widget.type === 'SALES') {
    return { config: widget.config, notApplied: active.map((a) => a.filter) }
  }

  if (widget.type === 'VIEW') {
    const { merged, notApplied } = mergeIntoSource(
      widget.config as ViewConfig,
      active,
      now,
    )
    return { config: merged, notApplied }
  }

  if (widget.type === 'CHART') {
    const config = widget.config as ChartConfig
    if (config.chartType === 'calculated' && config.calculated) {
      return mergeIntoCalculated(config, config.calculated, active, now)
    }
    const { merged, notApplied } = mergeIntoSource(
      config,
      active,
      now,
      !config.compareRange,
    )
    return { config: merged, notApplied }
  }

  return { config: widget.config, notApplied: [] }
}

/** Option of a field filter: the pt-BR text the viewer sees and filters by. */
export type FilterOption = { value: string; label: string }

const MAX_OPTIONS = 200

/** Sorted, de-duplicated options of the distinct texts found in the rows. */
export function optionsFromLabels(labels: Iterable<string>): FilterOption[] {
  const unique = [...new Set(labels)].filter((label) => label !== '')
  unique.sort((a, b) => a.localeCompare(b, 'pt-BR'))
  return unique.slice(0, MAX_OPTIONS).map((label) => ({ value: label, label }))
}

type WidgetLike = { type: string; config: unknown }

/** Data sources a widget reads rows from (none for sales, text, iframe). */
export function widgetSources(
  widget: WidgetLike,
): (ChartSource | ViewSource)[] {
  if (widget.type === 'VIEW') {
    return [(widget.config as ViewConfig).source]
  }
  if (widget.type !== 'CHART') return []
  const config = widget.config as ChartConfig
  if (config.chartType === 'calculated') {
    const sides = config.calculated
      ? [config.calculated.a, config.calculated.b]
      : []
    return sides.flatMap((side) =>
      side.kind === 'metric' ? [side.source] : [],
    )
  }
  return config.source === 'socials' ? [] : [config.source]
}

/** Fields (key and label) the dashboard's widget sources have, deduplicated. */
export function fieldChoicesOf(
  widgets: WidgetLike[],
): { key: string; label: string }[] {
  const byKey = new Map<string, string>()
  for (const widget of widgets) {
    for (const source of widgetSources(widget)) {
      for (const field of VIEW_SOURCE_FIELDS[source as ViewSource] ?? []) {
        if (!DATE_FIELD.test(field.key) && !byKey.has(field.key)) {
          byKey.set(field.key, field.label)
        }
      }
    }
  }
  return [...byKey].map(([key, label]) => ({ key, label }))
}

/** One-click filters offered by the editor, besides any field. */
export const DASHBOARD_FILTER_PRESETS: DashboardFilter[] = [
  { kind: 'period', key: 'period', label: 'Período' },
  { kind: 'field', key: 'campaign', field: 'campaign', label: 'Campanha' },
  { kind: 'field', key: 'source', field: 'source', label: 'Origem' },
  { kind: 'field', key: 'product', field: 'product', label: 'Produto' },
  { kind: 'field', key: 'segment', field: 'segment', label: 'Segmento' },
  { kind: 'field', key: 'channel', field: 'channel', label: 'Canal' },
  { kind: 'field', key: 'ownerId', field: 'ownerId', label: 'Vendedor' },
  { kind: 'field', key: 'company', field: 'company', label: 'Empresa' },
]

export const DASHBOARD_FILTER_PERIOD_LABELS: Record<
  (typeof DASHBOARD_FILTER_PERIODS)[number],
  string
> = {
  today: 'Hoje',
  '7d': '7 dias',
  '30d': '30 dias',
  month: 'Este mês',
  year: 'Este ano',
}
