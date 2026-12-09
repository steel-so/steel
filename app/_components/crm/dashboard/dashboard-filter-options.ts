'use client'

import * as React from 'react'
import {
  type FilterOption,
  optionsFromLabels,
  resolveSourceField,
  widgetSources,
} from '@/app/_components/crm/dashboard/dashboard-filters'
import { fetchDashboardRows } from '@/app/_components/crm/dashboard/use-dashboard-rows'
import {
  filterOptionsOf,
  type RefLabels,
  type Row,
  refLabelsOf,
  withDerivedFields,
} from '@/app/_components/crm/dashboard/widget-data'
import {
  lookupModuleOf,
  sourceNeedsLookups,
  sourceResource,
} from '@/app/_components/crm/dashboard/widget-meta'
import { fetchDashboardLookups } from '@/src/hooks/use-dashboard-lookups'
import type {
  ChartSource,
  DashboardFilter,
  ViewSource,
} from '@/src/schemas/crm-dashboard.schema'
import type { CrmDashboardLookupsDTO } from '@/types/crm-dashboard'

type Source = ChartSource | ViewSource

function textsOf(
  source: Source,
  field: string,
  raw: unknown,
  labels: RefLabels,
): string[] {
  if (Array.isArray(raw))
    return raw.flatMap((v) => textsOf(source, field, v, labels))
  if (typeof raw === 'boolean') return [raw ? 'Sim' : 'Não']
  if (typeof raw === 'number') return [String(raw)]
  if (typeof raw !== 'string' || raw === '') return []
  const label =
    labels[field]?.get(raw) ??
    filterOptionsOf(source, field)?.find((option) => option.value === raw)
      ?.label
  return [label ?? raw]
}

/**
 * Distinct values of each field filter, taken from the rows the widgets of
 * the dashboard read (their sources that have the field), as pt-BR texts.
 */
export async function loadFilterOptions(
  workspaceId: string,
  widgets: { type: string; config: unknown }[],
  filters: DashboardFilter[],
): Promise<Record<string, FilterOption[]>> {
  const fieldFilters = filters.filter((f) => f.kind === 'field')
  if (fieldFilters.length === 0) return {}

  const sources = new Set<Source>()
  for (const widget of widgets) {
    for (const source of widgetSources(widget)) {
      const readable = sourceResource(source as ChartSource) !== ''
      const relevant = fieldFilters.some(
        (f) => f.kind === 'field' && resolveSourceField(source, f.field),
      )
      if (readable && relevant) sources.add(source)
    }
  }

  const loaded = await Promise.all(
    [...sources].map(async (source) => {
      const url = `/api/workspaces/${workspaceId}/${sourceResource(source as ChartSource)}`
      const [rows, lookups] = await Promise.all([
        fetchDashboardRows(url).catch((): Row[] => []),
        sourceNeedsLookups(source as ChartSource)
          ? fetchDashboardLookups(
              workspaceId,
              lookupModuleOf(source as ChartSource),
            ).catch((): CrmDashboardLookupsDTO | null => null)
          : Promise.resolve(null),
      ])
      return {
        source,
        rows: withDerivedFields(source as ViewSource, rows),
        labels: refLabelsOf(lookups, source),
      }
    }),
  )

  const result: Record<string, FilterOption[]> = {}
  for (const filter of fieldFilters) {
    if (filter.kind !== 'field') continue
    const texts = new Set<string>()
    for (const { source, rows, labels } of loaded) {
      const field = resolveSourceField(source, filter.field)
      if (!field) continue
      for (const row of rows) {
        for (const text of textsOf(source, field, row[field], labels)) {
          texts.add(text)
        }
      }
    }
    result[filter.key] = optionsFromLabels(texts)
  }
  return result
}

export function useFilterOptions(
  workspaceId: string,
  widgets: { type: string; config: unknown }[],
  filters: DashboardFilter[],
): Record<string, FilterOption[]> {
  const [options, setOptions] = React.useState<Record<string, FilterOption[]>>(
    {},
  )
  const latest = React.useRef({ widgets, filters })
  latest.current = { widgets, filters }
  const widgetsKey = JSON.stringify(widgets.map((w) => widgetSources(w)))
  const filtersKey = JSON.stringify(filters)
  React.useEffect(() => {
    let active = true
    const { widgets: current, filters: currentFilters } = latest.current
    void loadFilterOptions(workspaceId, current, currentFilters).then(
      (next) => {
        if (active) setOptions(next)
      },
    )
    return () => {
      active = false
    }
  }, [workspaceId, widgetsKey, filtersKey])
  return options
}
