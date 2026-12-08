'use client'

import { ReportExportMenu } from '@/app/_components/crm/reports/report-export-menu'
import {
  ReportFilterBar,
  type ReportFilterValue,
} from '@/app/_components/crm/reports/report-filter-bar'
import {
  reportDownloadUrl,
  useCrmReportFilterOptions,
} from '@/src/hooks/use-crm-report-hub'
import {
  type SalesReportFilterState,
  salesReportQuery,
} from '@/src/hooks/use-crm-sales-report'
import {
  matchPeriodPreset,
  parseDayKey,
  type ReportPeriodPreset,
  resolvePeriodPreset,
  toDayKey,
} from '@/src/lib/crm-reports/filters'
import { SALES_REPORT_ID } from '@/src/lib/crm-reports/sales-performance/definitions'

export interface SalesReportControlsProps {
  workspaceId: string
  filters: SalesReportFilterState
  onChange: (filters: SalesReportFilterState) => void
}

const LIST_FIELDS = [
  ['teamIds', 'teamId'],
  ['userIds', 'userId'],
  ['origins', 'origin'],
  ['temperatures', 'temperature'],
  ['stages', 'stage'],
] as const

function toBarValue(filters: SalesReportFilterState): ReportFilterValue {
  const value: ReportFilterValue = {}
  const from = parseDayKey(filters.from)
  const to = parseDayKey(filters.to, true)
  const preset = from && to ? matchPeriodPreset(from, to) : null
  if (preset) value.period = preset
  else {
    value.from = filters.from
    value.to = filters.to
  }
  for (const [barKey, stateKey] of LIST_FIELDS) {
    if (filters[stateKey]) value[barKey] = filters[stateKey]
  }
  return value
}

function fromBarValue(
  value: ReportFilterValue,
  current: SalesReportFilterState,
): SalesReportFilterState {
  let { from, to } = current
  if (value.period) {
    const range = resolvePeriodPreset(
      value.period as ReportPeriodPreset,
      new Date(),
    )
    from = toDayKey(range.from)
    to = toDayKey(range.to)
  } else {
    from = value.from ?? from
    to = value.to ?? to
  }
  return {
    from,
    to,
    teamId: value.teamIds ?? '',
    userId: value.userIds ?? '',
    origin: value.origins ?? '',
    temperature: value.temperatures ?? '',
    stage: value.stages ?? '',
  }
}

/** The shared report filter bar, driven by the page's filter state. */
export function SalesReportControls({
  workspaceId,
  filters,
  onChange,
}: SalesReportControlsProps) {
  const options = useCrmReportFilterOptions(workspaceId)

  return (
    <ReportFilterBar
      value={toBarValue(filters)}
      options={options.data}
      onChange={(next) => onChange(fromBarValue(next, filters))}
    />
  )
}

export function SalesReportExport({
  workspaceId,
  filters,
  disabled,
}: {
  workspaceId: string
  filters: SalesReportFilterState
  disabled?: boolean
}) {
  return (
    <ReportExportMenu
      disabled={disabled}
      onExport={(format) =>
        window.location.assign(
          reportDownloadUrl(
            workspaceId,
            SALES_REPORT_ID,
            format,
            salesReportQuery(filters),
          ),
        )
      }
    />
  )
}
