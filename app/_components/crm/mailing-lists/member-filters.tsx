'use client'

import { Cancel01Icon, Search01Icon } from '@hugeicons-pro/core-stroke-rounded'
import { STAGE_LABELS } from '@/app/_components/crm/crm-lead-stage'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { CrmMailingListFacetsDTO } from '@/types/crm-email-marketing'
import {
  MEMBER_STATUS_LABELS,
  MEMBER_STATUSES,
  TEMPERATURE_LABELS,
  TEMPERATURES,
} from './mailing-list-labels'

export type MemberFilters = {
  q: string
  status: string
  temperature: string
  leadStage: string
  company: string
  location: string
  origin: string
}

export const EMPTY_FILTERS: MemberFilters = {
  q: '',
  status: '',
  temperature: '',
  leadStage: '',
  company: '',
  location: '',
  origin: '',
}

export function activeFilterCount(filters: MemberFilters): number {
  return Object.values(filters).filter(Boolean).length
}

/** Query string of the members/export endpoints for the active filters. */
export function filtersToQuery(filters: MemberFilters): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value)
  }
  const text = params.toString()
  return text ? `?${text}` : ''
}

const ALL = '__all__'

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (next: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <Select
      value={value || ALL}
      onValueChange={(next) => onChange(!next || next === ALL ? '' : next)}
    >
      <SelectTrigger
        size='sm'
        aria-label={label}
        className='h-8 min-w-0 flex-1 basis-32 text-xs'
      >
        <SelectValue>
          {(current: string) =>
            current === ALL
              ? label
              : (options.find((o) => o.value === current)?.label ?? label)
          }
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{label}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

const asOptions = (values: string[]) =>
  values.map((value) => ({ value, label: value }))

/** Search plus the five segmentation filters (company, place, origin, temperature, stage) and status. */
export function MemberFiltersBar({
  filters,
  onChange,
  facets,
}: {
  filters: MemberFilters
  onChange: (next: MemberFilters) => void
  facets: CrmMailingListFacetsDTO | undefined
}) {
  const set = (key: keyof MemberFilters) => (value: string) =>
    onChange({ ...filters, [key]: value })
  const active = activeFilterCount(filters)

  return (
    <div className='flex flex-col gap-2'>
      <div className='relative'>
        <SteelIcon
          icon={Search01Icon}
          strokeWidth={2}
          className='-translate-y-1/2 pointer-events-none absolute top-1/2 left-2.5 size-4 text-muted-foreground'
        />
        <Input
          value={filters.q}
          onChange={(e) => set('q')(e.target.value)}
          placeholder='Buscar por nome, e-mail, telefone ou empresa…'
          className='h-8 pl-8 text-sm'
        />
      </div>
      <div className='flex flex-wrap gap-1.5'>
        <FilterSelect
          label='Status'
          value={filters.status}
          onChange={set('status')}
          options={MEMBER_STATUSES.map((s) => ({
            value: s,
            label: MEMBER_STATUS_LABELS[s],
          }))}
        />
        <FilterSelect
          label='Temperatura'
          value={filters.temperature}
          onChange={set('temperature')}
          options={TEMPERATURES.map((t) => ({
            value: t,
            label: TEMPERATURE_LABELS[t],
          }))}
        />
        <FilterSelect
          label='Etapa comercial'
          value={filters.leadStage}
          onChange={set('leadStage')}
          options={Object.entries(STAGE_LABELS).map(([value, label]) => ({
            value,
            label,
          }))}
        />
        <FilterSelect
          label='Empresa'
          value={filters.company}
          onChange={set('company')}
          options={asOptions(facets?.companies ?? [])}
        />
        <FilterSelect
          label='Localização'
          value={filters.location}
          onChange={set('location')}
          options={asOptions(facets?.locations ?? [])}
        />
        <FilterSelect
          label='Origem'
          value={filters.origin}
          onChange={set('origin')}
          options={asOptions(facets?.origins ?? [])}
        />
        {active > 0 ? (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='h-8 text-muted-foreground text-xs'
            onClick={() => onChange(EMPTY_FILTERS)}
          >
            <SteelIcon
              icon={Cancel01Icon}
              strokeWidth={2}
              className='size-3.5'
            />
            Limpar ({active})
          </Button>
        ) : null}
      </div>
    </div>
  )
}
