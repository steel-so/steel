'use client'

import { useEffect, useRef, useState } from 'react'
import { LEAD_STAGES, STAGE_LABELS } from '@/app/_components/crm/crm-lead-stage'
import {
  OpportunityLossDialog,
  type OpportunityLossInput,
} from '@/app/_components/crm/opportunity-loss-dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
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
import { cn } from '@/lib/utils'
import {
  useCrmLeadStageEvents,
  useMoveCrmLeadStage,
  useRevertCrmLeadStageEvent,
} from '@/src/hooks/use-crm-lead-stage-events'
import {
  REVERT_TARGET_MESSAGES,
  resolveRevertTarget,
} from '@/src/lib/crm-lead-revert'
import type { CrmLeadDTO, CrmLeadStageDTO } from '@/types/crm-lead'

/**
 * Move manual de etapa (qualquer etapa) e o histórico de mudanças do lead,
 * com o botão Reverter nas mudanças que ainda podem voltar. O link do aviso
 * "etapa alterada automaticamente" (`?revert=<historyId>`) chega em
 * `revertEventId`: o histórico destaca a mudança e pede a confirmação.
 */
export function LeadStageMovePanel({
  workspaceId,
  lead,
  onChanged,
  revertEventId,
  onRevertHandled,
}: {
  workspaceId: string
  lead: CrmLeadDTO
  onChanged: () => void
  revertEventId?: string | null
  /** The link was settled (confirmed, cancelled or invalid): drop it from the URL. */
  onRevertHandled?: () => void
}) {
  const { data: events, isError } = useCrmLeadStageEvents(workspaceId, lead.id)
  const move = useMoveCrmLeadStage(workspaceId)
  const revert = useRevertCrmLeadStageEvent(workspaceId)

  const [askingLoss, setAskingLoss] = useState(false)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const handledLink = useRef<string | null>(null)

  useEffect(() => {
    if (!revertEventId || handledLink.current === revertEventId) return
    if (isError) {
      handledLink.current = revertEventId
      notify.error(REVERT_TARGET_MESSAGES['load-failed'])
      onRevertHandled?.()
      return
    }
    if (!events) return
    handledLink.current = revertEventId
    const target = resolveRevertTarget(events, revertEventId)
    if (target.status === 'ready') {
      setConfirmingId(target.event.id)
      return
    }
    if (target.status === 'already-reverted') {
      notify.info(REVERT_TARGET_MESSAGES[target.status])
    } else {
      notify.error(REVERT_TARGET_MESSAGES[target.status])
    }
    onRevertHandled?.()
  }, [revertEventId, events, isError, onRevertHandled])

  useEffect(() => {
    if (!revertEventId || !events) return
    document
      .querySelector(`[data-event-id="${revertEventId}"]`)
      ?.scrollIntoView?.({ block: 'center' })
  }, [revertEventId, events])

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

  function closeConfirmation() {
    setConfirmingId(null)
    onRevertHandled?.()
  }

  async function confirmRevert() {
    if (!confirmingId) return
    await handleRevert(confirmingId)
    closeConfirmation()
  }

  const confirming = events?.find((event) => event.id === confirmingId)

  return (
    <div className='flex flex-col gap-3' data-testid='lead-stage-panel'>
      <AlertDialog
        open={confirmingId !== null}
        onOpenChange={(open) => {
          if (!open) closeConfirmation()
        }}
      >
        <AlertDialogContent data-testid='lead-revert-dialog'>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Reverter movimentação automática?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirming
                ? `O lead volta de "${STAGE_LABELS[confirming.toStage]}" para "${STAGE_LABELS[confirming.fromStage]}".`
                : 'O lead volta para a etapa anterior.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void confirmRevert()}
              disabled={revert.isPending}
              data-testid='lead-revert-confirm'
            >
              Reverter
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
                data-event-id={event.id}
                data-focused={event.id === revertEventId ? 'true' : undefined}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-md border p-2 text-xs',
                  event.id === revertEventId &&
                    'border-primary ring-2 ring-primary/30',
                )}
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
                    Reverter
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
