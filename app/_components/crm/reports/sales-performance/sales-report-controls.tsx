'use client'

import { LEAD_ORIGINS } from '@/src/lib/crm-lead-origin'
import { CRM_LEAD_STAGE_LABELS, CRM_LEAD_STAGES } from '@/src/lib/crm-funnel'
import type { SalesReportFilterState } from '@/src/hooks/use-crm-sales-report'

export interface SalesReportControlsProps {
  filters: SalesReportFilterState
  onChange: (filters: SalesReportFilterState) => void
  teams: { id: string; name: string }[]
  /** `null` hides the user filter (the viewer only sees their own row). */
  users: { id: string; name: string }[] | null
}

const TEMPERATURES = [
  { value: 'COLD', label: 'Frio' },
  { value: 'WARM', label: 'Morno' },
  { value: 'HOT', label: 'Quente' },
] as const

const fieldClass =
  'h-8 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50'

function Field({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label className='flex flex-col gap-1 text-muted-foreground text-xs'>
      {label}
      {children}
    </label>
  )
}

function Select({
  label,
  value,
  onChange,
  options,
  anyLabel,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  anyLabel: string
}) {
  return (
    <Field label={label}>
      <select
        className={fieldClass}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value=''>{anyLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  )
}

/**
 * Filter bar of the report. It is the one file that stands in for the shared
 * `ReportFilterBar`/`ReportExportMenu` of '@/app/_components/crm/reports';
 * swap them in here and nothing else in the page changes.
 */
export function SalesReportControls({
  filters,
  onChange,
  teams,
  users,
}: SalesReportControlsProps) {
  const set = (patch: Partial<SalesReportFilterState>) =>
    onChange({ ...filters, ...patch })

  return (
    <form
      aria-label='Filtros do relatório'
      className='flex flex-wrap items-end gap-3'
      onSubmit={(event) => event.preventDefault()}
    >
      <Field label='De'>
        <input
          type='date'
          className={fieldClass}
          value={filters.from}
          max={filters.to || undefined}
          onChange={(event) => set({ from: event.target.value })}
        />
      </Field>
      <Field label='Até'>
        <input
          type='date'
          className={fieldClass}
          value={filters.to}
          min={filters.from || undefined}
          onChange={(event) => set({ to: event.target.value })}
        />
      </Field>
      {teams.length > 0 ? (
        <Select
          label='Equipe'
          anyLabel='Todas'
          value={filters.teamId}
          onChange={(teamId) => set({ teamId })}
          options={teams.map((team) => ({ value: team.id, label: team.name }))}
        />
      ) : null}
      {users ? (
        <Select
          label='Vendedor'
          anyLabel='Todos'
          value={filters.userId}
          onChange={(userId) => set({ userId })}
          options={users.map((user) => ({ value: user.id, label: user.name }))}
        />
      ) : null}
      <Select
        label='Origem'
        anyLabel='Todas'
        value={filters.origin}
        onChange={(origin) => set({ origin })}
        options={LEAD_ORIGINS.map((origin) => ({ value: origin, label: origin }))}
      />
      <Select
        label='Temperatura'
        anyLabel='Todas'
        value={filters.temperature}
        onChange={(temperature) =>
          set({ temperature: temperature as SalesReportFilterState['temperature'] })
        }
        options={[...TEMPERATURES]}
      />
      <Select
        label='Etapa atual'
        anyLabel='Todas'
        value={filters.stage}
        onChange={(stage) => set({ stage })}
        options={CRM_LEAD_STAGES.map((stage) => ({
          value: stage,
          label: CRM_LEAD_STAGE_LABELS[stage],
        }))}
      />
    </form>
  )
}
