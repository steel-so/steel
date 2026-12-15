'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import {
  useCrmCampaignAudiencePreview,
  useUpdateCrmCampaign,
} from '@/src/hooks/use-crm-campaigns'
import type { CrmCampaignDetailDTO } from '@/types/crm-campaign'
import type { CampaignDraft } from './campaign-draft'

/** "Termômetro de agressividade": seconds between two WhatsApp messages. */
export const PACE_LEVELS = [
  { seconds: 60, label: 'Muito cauteloso' },
  { seconds: 45, label: 'Cauteloso' },
  { seconds: 30, label: 'Padrão' },
  { seconds: 15, label: 'Rápido' },
  { seconds: 5, label: 'Agressivo' },
] as const

const AGGRESSIVE_SECONDS = 5

/** "1 h 40 min", "25 min" or "menos de 1 min" for `count` messages. */
export function estimatedDuration(count: number, seconds: number): string {
  const minutes = Math.round((count * seconds) / 60)
  if (minutes < 1) return 'menos de 1 minuto'
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/**
 * Pace picker. `value` null = campaign created before the setting existed:
 * it keeps the provider's minimum pace until the user picks a level.
 */
export function CampaignPaceField({
  value,
  onChange,
  recipients,
  running = false,
  id = 'campaign-pace',
}: {
  value: number | null
  onChange: (seconds: number) => void
  /** WhatsApp recipients, for the estimated total time. */
  recipients?: number
  /** The campaign is already sending: the change only reaches new batches. */
  running?: boolean
  id?: string
}) {
  return (
    <div className='flex flex-col gap-2'>
      <Label id={`${id}-label`}>Ritmo de envio do WhatsApp</Label>
      <fieldset
        aria-labelledby={`${id}-label`}
        className='m-0 grid min-w-0 grid-cols-2 gap-2 border-0 p-0 sm:grid-cols-5'
      >
        {PACE_LEVELS.map((level) => {
          const selected = value === level.seconds
          return (
            <button
              key={level.seconds}
              type='button'
              aria-pressed={selected}
              onClick={() => onChange(level.seconds)}
              className={cn(
                'flex min-w-0 flex-col items-start rounded-lg border p-2 text-left text-sm transition-colors',
                selected ? 'border-primary bg-primary/5' : 'hover:bg-muted/50',
                level.seconds === AGGRESSIVE_SECONDS &&
                  selected &&
                  'border-destructive bg-destructive/5',
              )}
            >
              <span className='font-medium'>{level.label}</span>
              <span className='text-muted-foreground text-xs'>
                {level.seconds} s
              </span>
            </button>
          )
        })}
      </fieldset>
      <p className='text-muted-foreground text-xs'>
        Mais devagar = menos bloqueio da Meta e mais entregas.
      </p>
      {value === AGGRESSIVE_SECONDS ? (
        <p role='alert' className='text-destructive text-xs'>
          Alto risco de bloqueio e erros 131049/131026.
        </p>
      ) : null}
      {value === null ? (
        <p className='text-muted-foreground text-xs'>
          Esta campanha usa o ritmo mínimo do provedor. Escolha um nível para
          controlar o intervalo.
        </p>
      ) : recipients !== undefined && recipients > 0 ? (
        <p className='text-muted-foreground text-xs'>
          Tempo estimado para {recipients} contato(s):{' '}
          <strong>{estimatedDuration(recipients, value)}</strong>. Fora da
          janela de envio, o restante espera o próximo horário.
        </p>
      ) : null}
      {running ? (
        <p className='text-muted-foreground text-xs'>
          Vale só para os próximos lotes: o que já está na fila segue no ritmo
          anterior.
        </p>
      ) : null}
    </div>
  )
}

/** Wizard version: edits the draft; shows the estimate from the audience. */
export function CampaignPaceSection({
  workspaceId,
  draft,
  onChange,
}: {
  workspaceId: string
  draft: CampaignDraft
  onChange: (patch: Partial<CampaignDraft>) => void
}) {
  const preview = useCrmCampaignAudiencePreview(
    workspaceId,
    draft.audience,
    draft.whatsappEnabled,
    draft.emailEnabled,
  )
  return (
    <CampaignPaceField
      value={draft.sendIntervalSeconds}
      onChange={(sendIntervalSeconds) => onChange({ sendIntervalSeconds })}
      recipients={preview.data?.whatsapp.reachable}
    />
  )
}

/** Running campaign: saves the pace alone (applies to the next batches). */
export function CampaignPaceCard({
  workspaceId,
  campaign,
}: {
  workspaceId: string
  campaign: CrmCampaignDetailDTO
}) {
  const update = useUpdateCrmCampaign(workspaceId, campaign.id)
  const [value, setValue] = useState<number | null>(
    campaign.sendIntervalSeconds,
  )
  const dirty = value !== campaign.sendIntervalSeconds
  const live = campaign.status === 'SENDING' || campaign.status === 'PAUSED'

  return (
    <section
      aria-label='Ritmo de envio'
      className='flex min-w-0 flex-col gap-3 rounded-xl border p-4'
    >
      <CampaignPaceField
        id='campaign-dashboard-pace'
        value={value}
        onChange={setValue}
        running={live}
      />
      <div>
        <Button
          size='sm'
          disabled={!dirty || value === null || update.isPending}
          onClick={() =>
            value !== null &&
            update.mutate(
              { sendIntervalSeconds: value },
              {
                onSuccess: () => notify.success('Ritmo salvo'),
                onError: (error) =>
                  notify.error(error, 'Erro ao salvar o ritmo'),
              },
            )
          }
        >
          Salvar ritmo
        </Button>
      </div>
    </section>
  )
}
