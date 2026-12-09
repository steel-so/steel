'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { updateCrmResource } from '@/src/hooks/use-crm-resource-list'
import type { CrmLeadDTO, CrmLeadTemperatureDTO } from '@/types/crm-lead'
import {
  TEMPERATURE_BAR,
  TEMPERATURE_LABELS,
  TEMPERATURE_TEXT,
  TEMPERATURES,
} from './crm-lead-temperature'

export async function patchLead(
  workspaceId: string,
  leadId: string,
  patch: Record<string, unknown>,
  onChanged: () => void,
) {
  const result = await updateCrmResource(workspaceId, 'leads', leadId, patch)
  if (!result.ok) {
    notify.error(result.message ?? 'Não foi possível salvar o lead.')
    return false
  }
  onChanged()
  return true
}

/**
 * The lead's temperature. Automatic until someone picks a value here, which
 * locks it against the signals; "Automático" gives control back.
 */
export function LeadTemperatureSelect({
  workspaceId,
  lead,
  onChanged,
}: {
  workspaceId: string
  lead: Pick<CrmLeadDTO, 'id' | 'temperature' | 'temperatureManual'>
  onChanged: () => void
}) {
  return (
    <div
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label='Alterar temperatura'
          className='flex items-center gap-1.5 rounded px-1.5 py-0.5 outline-none hover:bg-muted'
        >
          <span
            className={cn(
              'size-2 rounded-full',
              TEMPERATURE_BAR[lead.temperature],
            )}
          />
          <span
            className={cn(
              'font-medium text-xs',
              TEMPERATURE_TEXT[lead.temperature],
            )}
          >
            {TEMPERATURE_LABELS[lead.temperature]}
          </span>
          {lead.temperatureManual ? (
            <span className='text-[10px] text-muted-foreground'>manual</span>
          ) : null}
        </DropdownMenuTrigger>
        <DropdownMenuContent align='start'>
          {TEMPERATURES.map((value: CrmLeadTemperatureDTO) => (
            <DropdownMenuItem
              key={value}
              disabled={value === lead.temperature && lead.temperatureManual}
              onClick={() =>
                patchLead(
                  workspaceId,
                  lead.id,
                  { temperature: value },
                  onChanged,
                )
              }
            >
              {TEMPERATURE_LABELS[value]}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!lead.temperatureManual}
            onClick={() =>
              patchLead(
                workspaceId,
                lead.id,
                { temperatureAuto: true },
                onChanged,
              )
            }
          >
            Automático
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

/** Classification block of the lead sheet: temperature and score, both editable. */
export function LeadClassificationPanel({
  workspaceId,
  lead,
  onChanged,
}: {
  workspaceId: string
  lead: Pick<
    CrmLeadDTO,
    'id' | 'score' | 'scoreManual' | 'temperature' | 'temperatureManual'
  >
  onChanged: () => void
}) {
  const [draft, setDraft] = useState(String(lead.score))
  const [saving, setSaving] = useState(false)

  const parsed = Number(draft)
  const valid = draft.trim() !== '' && Number.isInteger(parsed) && parsed >= 0
  const dirty = valid && parsed !== lead.score

  const saveScore = async () => {
    setSaving(true)
    await patchLead(workspaceId, lead.id, { score: parsed }, onChanged)
    setSaving(false)
  }
  const resetScore = async () => {
    setSaving(true)
    const done = await patchLead(
      workspaceId,
      lead.id,
      { scoreAuto: true },
      onChanged,
    )
    if (done) setDraft(String(lead.score))
    setSaving(false)
  }

  return (
    <div className='mx-5 mb-4 flex flex-col gap-3 rounded-lg border p-3 text-sm'>
      <div className='flex items-center justify-between gap-2'>
        <span className='font-medium'>Classificação</span>
        <LeadTemperatureSelect
          workspaceId={workspaceId}
          lead={lead}
          onChanged={onChanged}
        />
      </div>
      <div className='flex items-center gap-2'>
        <label
          htmlFor={`lead-score-${lead.id}`}
          className='text-muted-foreground'
        >
          Score
        </label>
        <Input
          id={`lead-score-${lead.id}`}
          type='number'
          min={0}
          className='h-8 w-24'
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && dirty) void saveScore()
          }}
        />
        <Button
          size='sm'
          disabled={!dirty || saving}
          onClick={() => void saveScore()}
        >
          Salvar
        </Button>
        {lead.scoreManual ? (
          <Button
            size='sm'
            variant='ghost'
            disabled={saving}
            onClick={() => void resetScore()}
          >
            Automático
          </Button>
        ) : null}
      </div>
      <p className='text-muted-foreground text-xs'>
        {lead.scoreManual || lead.temperatureManual
          ? 'Valores editados à mão não mudam com a automação. Use “Automático” para voltar.'
          : 'Calculados automaticamente pelas interações e conversas do lead.'}
      </p>
    </div>
  )
}
