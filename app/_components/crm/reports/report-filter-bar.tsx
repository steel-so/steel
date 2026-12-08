'use client'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  DEFAULT_REPORT_PERIOD,
  REPORT_FILTER_LIST_KEYS,
  REPORT_PERIOD_PRESETS,
  type ReportFilterListKey,
  toDayKey,
} from '@/src/lib/crm-reports/filters'
import type { CrmReportFilterOptionsDTO } from '@/types/crm-report-hub'

export type ReportFilterValue = Record<string, string>

type Choice = { value: string; label: string }

const CHANNELS: Choice[] = [
  { value: 'EMAIL', label: 'E-mail' },
  { value: 'WHATSAPP', label: 'WhatsApp' },
]
const TEMPERATURES: Choice[] = [
  { value: 'COLD', label: 'Frio' },
  { value: 'WARM', label: 'Morno' },
  { value: 'HOT', label: 'Quente' },
]
const CUSTOMER_STATUS: Choice[] = [
  { value: 'ACTIVE', label: 'Cliente ativo' },
  { value: 'INACTIVE', label: 'Cliente inativo' },
]
const STATES: Choice[] = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
].map((uf) => ({ value: uf, label: uf }))

const toChoices = (items: { id: string; name: string }[]): Choice[] =>
  items.map((item) => ({ value: item.id, label: item.name }))

export function reportFilterGroups(
  options: CrmReportFilterOptionsDTO | undefined,
): { key: ReportFilterListKey; label: string; choices: Choice[] }[] {
  return [
    {
      key: 'campaignIds',
      label: 'Campanha',
      choices: toChoices(options?.campaigns ?? []),
    },
    {
      key: 'origins',
      label: 'Origem',
      choices: (options?.origins ?? []).map((o) => ({ value: o, label: o })),
    },
    {
      key: 'productIds',
      label: 'Produto',
      choices: toChoices(options?.products ?? []),
    },
    {
      key: 'segments',
      label: 'Segmento',
      choices: (options?.segments ?? []).map((s) => ({ value: s, label: s })),
    },
    { key: 'channels', label: 'Canal', choices: CHANNELS },
    {
      key: 'userIds',
      label: 'Usuário',
      choices: toChoices(options?.users ?? []),
    },
    {
      key: 'teamIds',
      label: 'Equipe',
      choices: toChoices(options?.teams ?? []),
    },
    { key: 'stages', label: 'Etapa', choices: options?.stages ?? [] },
    { key: 'temperatures', label: 'Temperatura', choices: TEMPERATURES },
    { key: 'states', label: 'Estado', choices: STATES },
    { key: 'customerStatus', label: 'Cliente', choices: CUSTOMER_STATUS },
  ]
}

function selectedOf(value: ReportFilterValue, key: string): string[] {
  const raw = value[key]
  return raw ? raw.split(',').filter(Boolean) : []
}

function MultiFilter({
  label,
  choices,
  selected,
  onChange,
}: {
  label: string
  choices: Choice[]
  selected: string[]
  onChange: (next: string[]) => void
}) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant={selected.length ? 'secondary' : 'outline'}
            size='sm'
            aria-label={`Filtrar por ${label}`}
          />
        }
      >
        {label}
        {selected.length > 0 ? ` (${selected.length})` : ''}
      </PopoverTrigger>
      <PopoverContent align='start' className='max-h-72 w-64 overflow-y-auto'>
        {choices.length === 0 ? (
          <p className='text-sm text-muted-foreground'>Nada para escolher.</p>
        ) : (
          <ul className='flex flex-col gap-2'>
            {choices.map((choice) => {
              const checked = selected.includes(choice.value)
              return (
                <li key={choice.value}>
                  {/* biome-ignore lint/a11y/noLabelWithoutControl: the Checkbox is the control */}
                  <label className='flex cursor-pointer items-center gap-2 text-sm'>
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(next) =>
                        onChange(
                          next
                            ? [...selected, choice.value]
                            : selected.filter((v) => v !== choice.value),
                        )
                      }
                    />
                    {choice.label}
                  </label>
                </li>
              )
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}

/**
 * Filter bar shared by every CRM report. Controlled: `value` is the flat
 * record that lives in the URL (`period` or `from`/`to` + comma lists).
 */
export function ReportFilterBar({
  value,
  options,
  onChange,
  onSaveView,
  onClearView,
}: {
  value: ReportFilterValue
  options?: CrmReportFilterOptionsDTO
  onChange: (next: ReportFilterValue) => void
  onSaveView?: () => void
  onClearView?: () => void
}) {
  const custom = Boolean(value.from || value.to)
  const period = custom ? 'custom' : value.period || DEFAULT_REPORT_PERIOD

  const patch = (changes: Record<string, string | undefined>) => {
    const next: ReportFilterValue = { ...value }
    for (const [key, v] of Object.entries(changes)) {
      if (v) next[key] = v
      else delete next[key]
    }
    onChange(next)
  }

  const activeLists = REPORT_FILTER_LIST_KEYS.filter(
    (key) => selectedOf(value, key).length > 0,
  )

  return (
    <fieldset
      className='flex flex-wrap items-center gap-2 min-w-0 border-0 p-0 m-0'
      aria-label='Filtros do relatório'
    >
      <select
        aria-label='Período'
        className='h-8 rounded-md border bg-background px-2 text-sm'
        value={period}
        onChange={(event) => {
          const next = event.target.value
          if (next === 'custom') {
            const today = toDayKey(new Date())
            patch({ period: undefined, from: today, to: today })
            return
          }
          patch({ period: next, from: undefined, to: undefined })
        }}
      >
        {REPORT_PERIOD_PRESETS.map((preset) => (
          <option key={preset.id} value={preset.id}>
            {preset.label}
          </option>
        ))}
        <option value='custom'>Personalizado</option>
      </select>

      {custom && (
        <>
          <Input
            type='date'
            aria-label='Data inicial'
            className='h-8 w-36'
            value={value.from ?? ''}
            onChange={(event) =>
              patch({ period: undefined, from: event.target.value })
            }
          />
          <Input
            type='date'
            aria-label='Data final'
            className='h-8 w-36'
            value={value.to ?? ''}
            onChange={(event) =>
              patch({ period: undefined, to: event.target.value })
            }
          />
        </>
      )}

      {reportFilterGroups(options).map((group) => (
        <MultiFilter
          key={group.key}
          label={group.label}
          choices={group.choices}
          selected={selectedOf(value, group.key)}
          onChange={(next) => patch({ [group.key]: next.join(',') })}
        />
      ))}

      {activeLists.length > 0 && (
        <Button
          type='button'
          variant='ghost'
          size='sm'
          onClick={() =>
            patch(
              Object.fromEntries(activeLists.map((key) => [key, undefined])),
            )
          }
        >
          Limpar filtros
        </Button>
      )}
      {onSaveView && (
        <Button type='button' variant='ghost' size='sm' onClick={onSaveView}>
          Salvar visão
        </Button>
      )}
      {onClearView && (
        <Button type='button' variant='ghost' size='sm' onClick={onClearView}>
          Restaurar padrão
        </Button>
      )}
    </fieldset>
  )
}
