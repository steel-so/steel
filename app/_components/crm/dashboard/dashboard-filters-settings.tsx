'use client'

import { Cancel01Icon, FilterIcon } from '@hugeicons-pro/core-stroke-rounded'
import * as React from 'react'
import {
  DASHBOARD_FILTER_PRESETS,
  fieldChoicesOf,
} from '@/app/_components/crm/dashboard/dashboard-filters'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  type CrmDashboardSettings,
  type DashboardFilter,
  MAX_DASHBOARD_FILTERS,
} from '@/src/schemas/crm-dashboard.schema'

function FilterLabelInput({
  filter,
  onRename,
}: {
  filter: DashboardFilter
  onRename: (label: string) => void
}) {
  const [label, setLabel] = React.useState(filter.label)
  React.useEffect(() => setLabel(filter.label), [filter.label])
  function commit() {
    const next = label.trim()
    if (next && next !== filter.label) onRename(next)
    else setLabel(filter.label)
  }
  return (
    <Input
      aria-label={`Nome do filtro ${filter.label}`}
      value={label}
      maxLength={60}
      onChange={(e) => setLabel(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit()
      }}
    />
  )
}

/** "Filtros do painel": up to 6 filters the viewer applies to every widget. */
export function DashboardFiltersSettings({
  settings,
  widgets,
  onChange,
}: {
  settings: CrmDashboardSettings
  widgets: { type: string; config: unknown }[]
  onChange: (settings: CrmDashboardSettings) => void
}) {
  const filters = settings.filters ?? []
  const full = filters.length >= MAX_DASHBOARD_FILTERS
  const choices = React.useMemo(() => fieldChoicesOf(widgets), [widgets])
  const [field, setField] = React.useState('')
  const [label, setLabel] = React.useState('')

  function save(next: DashboardFilter[]) {
    onChange({ ...settings, filters: next })
  }

  function add(filter: DashboardFilter) {
    if (full || filters.some((item) => item.key === filter.key)) return
    save([...filters, filter])
  }

  function addCustom() {
    const chosen = choices.find((choice) => choice.key === field)
    if (!chosen) return
    add({
      kind: 'field',
      key: chosen.key,
      field: chosen.key,
      label: label.trim() || chosen.label,
    })
    setField('')
    setLabel('')
  }

  return (
    <section className='space-y-3'>
      <div className='space-y-0.5'>
        <h3 className='font-medium text-sm'>Filtros do painel</h3>
        <p className='text-muted-foreground text-xs'>
          Quem vê o painel filtra todos os widgets de uma vez. Até{' '}
          {MAX_DASHBOARD_FILTERS} filtros.
        </p>
      </div>

      {filters.length === 0 ? (
        <p className='text-muted-foreground text-xs'>Nenhum filtro.</p>
      ) : (
        <ul className='space-y-1.5'>
          {filters.map((filter) => (
            <li key={filter.key} className='flex items-center gap-1.5'>
              <div className='min-w-0 flex-1'>
                <FilterLabelInput
                  filter={filter}
                  onRename={(next) =>
                    save(
                      filters.map((item) =>
                        item.key === filter.key
                          ? { ...item, label: next }
                          : item,
                      ),
                    )
                  }
                />
              </div>
              <span className='shrink-0 text-muted-foreground text-xs'>
                {filter.kind === 'period' ? 'Período' : 'Campo'}
              </span>
              <Button
                variant='ghost'
                size='icon-sm'
                aria-label={`Remover filtro ${filter.label}`}
                onClick={() =>
                  save(filters.filter((item) => item.key !== filter.key))
                }
              >
                <SteelIcon icon={Cancel01Icon} strokeWidth={2} />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className='space-y-1.5'>
        <span className='text-muted-foreground text-xs'>Adicionar</span>
        <div className='flex flex-wrap gap-1.5'>
          {DASHBOARD_FILTER_PRESETS.map((preset) => (
            <Button
              key={preset.key}
              variant='outline'
              size='sm'
              disabled={full || filters.some((item) => item.key === preset.key)}
              aria-label={`Adicionar filtro ${preset.label}`}
              onClick={() => add(preset)}
            >
              {preset.label}
            </Button>
          ))}
        </div>
      </div>

      <div className='flex flex-wrap items-center gap-1.5'>
        <select
          aria-label='Campo do filtro'
          value={field}
          disabled={full}
          onChange={(e) => {
            setField(e.target.value)
            setLabel(
              choices.find((choice) => choice.key === e.target.value)?.label ??
                '',
            )
          }}
          className='h-8 rounded-md border border-input bg-background px-2 text-sm dark:bg-input/30'
        >
          <option value=''>Outro campo…</option>
          {choices.map((choice) => (
            <option key={choice.key} value={choice.key}>
              {choice.label}
            </option>
          ))}
        </select>
        <Input
          aria-label='Nome do novo filtro'
          className='h-8 w-44'
          value={label}
          maxLength={60}
          disabled={full || !field}
          onChange={(e) => setLabel(e.target.value)}
        />
        <Button
          variant='outline'
          size='sm'
          disabled={full || !field}
          onClick={addCustom}
        >
          Adicionar campo
        </Button>
      </div>
    </section>
  )
}

export function DashboardFiltersDialog({
  open,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof DashboardFiltersSettings> & {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle className='flex items-center gap-2'>
            <SteelIcon icon={FilterIcon} strokeWidth={2} />
            Filtros do painel
          </DialogTitle>
          <DialogDescription>
            Os valores escolhidos por quem vê não ficam salvos no painel.
          </DialogDescription>
        </DialogHeader>
        <DashboardFiltersSettings {...props} />
      </DialogContent>
    </Dialog>
  )
}
