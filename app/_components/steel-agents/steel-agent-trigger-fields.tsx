'use client'

import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type {
  SteelAgentEventDTO,
  SteelAgentTriggerTypeDTO,
} from '@/types/steel-agent'
import { CRON_PRESETS, TIMEZONES } from './steel-agent-labels'

const CUSTOM = '__custom__'

export type SteelAgentTriggerValue = {
  triggerType: SteelAgentTriggerTypeDTO
  cron: string | null
  timezone: string
  eventKey: string | null
}

/**
 * The schedule (frequency, cron, time zone) or event fields of an agent
 * trigger. Shared by the full editor and the "Rotinas" tab.
 */
export function SteelAgentTriggerFields({
  value,
  events,
  disabled,
  onChange,
}: {
  value: SteelAgentTriggerValue
  events: SteelAgentEventDTO[]
  disabled: boolean
  onChange: <K extends keyof SteelAgentTriggerValue>(
    key: K,
    next: SteelAgentTriggerValue[K],
  ) => void
}) {
  const preset = CRON_PRESETS.some((p) => p.cron === value.cron)
    ? (value.cron as string)
    : CUSTOM
  return (
    <>
      {value.triggerType === 'SCHEDULE' ? (
        <div className='grid gap-4 sm:grid-cols-3'>
          <Field>
            <FieldLabel>Frequência</FieldLabel>
            <Select
              items={[
                ...CRON_PRESETS.map((p) => ({
                  value: p.cron,
                  label: p.label,
                })),
                { value: CUSTOM, label: 'Personalizada (cron)' },
              ]}
              value={preset}
              disabled={disabled}
              onValueChange={(next) => {
                if (next && next !== CUSTOM) onChange('cron', next as string)
                if (next === CUSTOM) onChange('cron', '')
              }}
            >
              <SelectTrigger aria-label='Frequência' className='w-full'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CRON_PRESETS.map((p) => (
                  <SelectItem key={p.cron} value={p.cron}>
                    {p.label}
                  </SelectItem>
                ))}
                <SelectItem value={CUSTOM}>Personalizada (cron)</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor='agent-cron'>Expressão cron</FieldLabel>
            <Input
              id='agent-cron'
              value={value.cron ?? ''}
              disabled={disabled}
              onChange={(e) => onChange('cron', e.target.value)}
              placeholder='minuto hora dia mês dia-da-semana'
              className='font-mono'
            />
          </Field>
          <Field>
            <FieldLabel>Fuso horário</FieldLabel>
            <Select
              items={TIMEZONES.map((tz) => ({ value: tz, label: tz }))}
              value={value.timezone}
              disabled={disabled}
              onValueChange={(next) =>
                next && onChange('timezone', next as string)
              }
            >
              <SelectTrigger aria-label='Fuso horário' className='w-full'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TIMEZONES.map((tz) => (
                  <SelectItem key={tz} value={tz}>
                    {tz}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
      ) : null}

      {value.triggerType === 'EVENT' ? (
        <Field>
          <FieldLabel>Evento</FieldLabel>
          <Select
            items={events.map((e) => ({ value: e.key, label: e.label }))}
            value={value.eventKey ?? ''}
            disabled={disabled}
            onValueChange={(next) =>
              next && onChange('eventKey', next as string)
            }
          >
            <SelectTrigger aria-label='Evento' className='w-full sm:w-96'>
              <SelectValue placeholder='Escolha o evento' />
            </SelectTrigger>
            <SelectContent>
              {events.map((e) => (
                <SelectItem key={e.key} value={e.key}>
                  {e.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>
            {events.find((e) => e.key === value.eventKey)?.description ??
              'O agente roda a cada vez que o evento acontecer.'}
          </FieldDescription>
        </Field>
      ) : null}
    </>
  )
}
