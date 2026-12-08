'use client'

import { useState } from 'react'
import { LEAD_STAGES, STAGE_LABELS } from '@/app/_components/crm/crm-lead-stage'
import {
  OpportunityLossDialog,
  type OpportunityLossInput,
} from '@/app/_components/crm/opportunity-loss-dialog'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { notify } from '@/lib/notify'
import {
  useCrmLeadStageEvents,
  useMoveCrmLeadStage,
  useRevertCrmLeadStageEvent,
} from '@/src/hooks/use-crm-lead-stage-events'
import type { CrmLeadDTO, CrmLeadStageDTO } from '@/types/crm-lead'

/**
 * Move manual de etapa (qualquer etapa) e o histórico de mudanças do lead,
 * com o botão de desfazer nas mudanças que ainda podem voltar.
 */
export function LeadStageMovePanel({
  workspaceId,
  lead,
  onChanged,
}: {
  workspaceId: string
  lead: CrmLeadDTO
  onChanged: () => void
}) {
  const { data: events } = useCrmLeadStageEvents(workspaceId, lead.id)
  const move = useMoveCrmLeadStage(workspaceId)
  const revert = useRevertCrmLeadStageEvent(workspaceId)

  const [askingLoss, setAskingLoss] = useState(false)

  async function handleMove(
    stage: CrmLeadStageDTO,
    loss?: OpportunityLossInput,
  ) {
    if (stage === lead.stage) return
    if (stage === 'LOST' && !loss) {
      setAskingLoss(true)
      return
    }
    try {
      await move.mutateAsync({ leadId: lead.id, stage, ...loss })
      notify.success(`Lead movido para "${STAGE_LABELS[stage]}"`)
      setAskingLoss(false)
      onChanged()
    } catch (err) {
      notify.error(err)
    }
  }

  async function handleRevert(eventId: string) {
    try {
      await revert.mutateAsync({ leadId: lead.id, eventId })
      notify.success('Mudança de etapa desfeita')
      onChanged()
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <div className='flex flex-col gap-3' data-testid='lead-stage-panel'>
      <OpportunityLossDialog
        open={askingLoss}
        stageName={STAGE_LABELS.LOST}
        subject='o lead'
        onConfirm={(loss) => void handleMove('LOST', loss)}
        onCancel={() => setAskingLoss(false)}
      />
      <div className='flex flex-col gap-1.5'>
        <p className='font-medium text-sm'>Mover para a etapa</p>
        <Select
          value={lead.stage}
          onValueChange={(value) => {
            if (value) void handleMove(value as CrmLeadStageDTO)
          }}
          disabled={move.isPending}
        >
          <SelectTrigger className='w-full' aria-label='Etapa do lead'>
            <SelectValue>{STAGE_LABELS[lead.stage]}</SelectValue>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {LEAD_STAGES.map((stage) => (
                <SelectItem key={stage} value={stage}>
                  {STAGE_LABELS[stage]}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      {events?.length ? (
        <div className='flex flex-col gap-1.5'>
          <p className='font-medium text-sm'>Histórico de etapas</p>
          <ul className='flex flex-col gap-1.5'>
            {events.map((event) => (
              <li
                key={event.id}
                className='flex items-center justify-between gap-2 rounded-md border p-2 text-xs'
              >
                <div className='min-w-0'>
                  <p>
                    {STAGE_LABELS[event.fromStage]} →{' '}
                    <span className='font-medium'>
                      {STAGE_LABELS[event.toStage]}
                    </span>
                  </p>
                  <p className='text-muted-foreground'>
                    {event.mode === 'AUTOMATIC' ? 'Automático' : 'Manual'} ·{' '}
                    {new Date(event.createdAt).toLocaleString('pt-BR')}
                    {event.revertedAt ? ' · desfeito' : ''}
                  </p>
                </div>
                {!event.revertedAt && event.source !== 'revert' ? (
                  <Button
                    size='sm'
                    variant='ghost'
                    onClick={() => void handleRevert(event.id)}
                    disabled={revert.isPending}
                  >
                    Desfazer
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
