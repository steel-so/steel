'use client'

import { useState } from 'react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { notify } from '@/lib/notify'
import {
  useSteelAgentCatalog,
  useUpdateSteelAgent,
} from '@/src/hooks/use-steel-agents'
import type { SteelAgentDTO } from '@/types/steel-agent'
import {
  formatAgentDate,
  nextRunLabel,
  routineWhenLabel,
} from './steel-agent-labels'
import {
  SteelAgentTriggerFields,
  type SteelAgentTriggerValue,
} from './steel-agent-trigger-fields'

const DEFAULT_CRON = '0 8 * * 1-5'

/** pt-BR problem with a draft trigger, or null when it can be sent. */
function draftProblem(draft: SteelAgentTriggerValue): string | null {
  if (draft.triggerType === 'SCHEDULE' && !draft.cron?.trim()) {
    return 'Informe a frequência ou a expressão cron.'
  }
  if (draft.triggerType === 'EVENT' && !draft.eventKey) {
    return 'Escolha o evento.'
  }
  return null
}

/**
 * The agent's routine (one per agent): its trigger, schedule or event, plus
 * pause/resume. A routine is the trigger of the agent itself; removing it
 * goes back to the manual trigger and never touches the run history.
 */
export function SteelAgentRoutine({
  workspaceId,
  agent,
}: {
  workspaceId: string
  agent: SteelAgentDTO
}) {
  // The server decides with the same rule as the PATCH.
  const canEdit = agent.canEdit ?? false
  const catalog = useSteelAgentCatalog(workspaceId)
  const update = useUpdateSteelAgent(workspaceId, agent.id)
  const events = catalog.data?.events ?? []
  const [form, setForm] = useState<'create' | 'edit' | null>(null)
  const [removing, setRemoving] = useState(false)
  const [draft, setDraft] = useState<SteelAgentTriggerValue>({
    triggerType: 'SCHEDULE',
    cron: DEFAULT_CRON,
    timezone: agent.timezone,
    eventKey: null,
  })
  const hasRoutine = agent.triggerType !== 'MANUAL'
  const keepsBoth =
    agent.mode === 'BOTH' ? ' O agente continua conversando no chat.' : ''

  function open(mode: 'create' | 'edit') {
    setDraft({
      triggerType: hasRoutine ? agent.triggerType : 'SCHEDULE',
      cron: agent.cron ?? DEFAULT_CRON,
      timezone: agent.timezone,
      eventKey: agent.eventKey,
    })
    setForm(mode)
  }

  async function run(
    patch: Parameters<typeof update.mutateAsync>[0],
    success: string,
  ): Promise<boolean> {
    try {
      await update.mutateAsync(patch)
      notify.success(success)
      return true
    } catch (error) {
      notify.error(error)
      return false
    }
  }

  async function save() {
    const problem = draftProblem(draft)
    if (problem) {
      notify.warning(problem)
      return
    }
    const creating = form === 'create'
    const saved = await run(
      {
        triggerType: draft.triggerType,
        cron: draft.triggerType === 'SCHEDULE' ? draft.cron?.trim() : null,
        eventKey: draft.triggerType === 'EVENT' ? draft.eventKey : null,
        timezone: draft.timezone,
        // A chat-only agent cannot run on a trigger: it also runs on its own.
        ...(agent.mode === 'CHAT' && { mode: 'BOTH' as const }),
        ...(creating && { enabled: true }),
      },
      creating
        ? agent.mode === 'CHAT'
          ? 'Rotina criada. O agente agora também roda sozinho (modo Ambos).'
          : 'Rotina criada.'
        : 'Rotina salva.',
    )
    if (saved) setForm(null)
  }

  async function remove() {
    const removed = await run(
      { triggerType: 'MANUAL', cron: null, eventKey: null },
      `Rotina removida. O histórico de execuções foi mantido.${keepsBoth}`,
    )
    if (removed) setRemoving(false)
  }

  return (
    <section aria-label='Rotina do agente' className='mb-4 space-y-3'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='space-y-0.5'>
          <h2 className='font-medium text-sm'>Rotina</h2>
          <p className='text-muted-foreground text-xs'>
            Quando o agente roda sozinho: em um horário ou quando algo
            acontece.
          </p>
        </div>
        {canEdit && !hasRoutine && form === null ? (
          <Button size='sm' onClick={() => open('create')}>
            Nova rotina
          </Button>
        ) : null}
      </div>

      {hasRoutine && form !== 'edit' ? (
        <div className='flex flex-col gap-3 rounded-xl border border-border/80 bg-card p-4'>
          <div className='flex flex-wrap items-center gap-2'>
            <p className='min-w-0 break-words font-medium text-sm'>
              {agent.name} · {routineWhenLabel(agent, events)}
            </p>
            <Badge variant={agent.enabled ? 'secondary' : 'outline'}>
              {agent.enabled ? 'Agente ativo' : 'Agente pausado'}
            </Badge>
          </div>
          <dl className='grid gap-1 text-muted-foreground text-xs sm:grid-cols-3'>
            <div className='min-w-0 break-words'>
              <dt className='inline'>Roda: </dt>
              <dd className='inline'>
                {agent.triggerType === 'SCHEDULE'
                  ? `${routineWhenLabel(agent, events)} (${agent.timezone})`
                  : routineWhenLabel(agent, events)}
              </dd>
            </div>
            <div className='min-w-0 break-words'>
              <dt className='inline'>Próxima execução: </dt>
              <dd className='inline'>
                {nextRunLabel(agent) ?? '—'}
              </dd>
            </div>
            <div className='min-w-0 break-words'>
              <dt className='inline'>Última execução: </dt>
              <dd className='inline'>
                {formatAgentDate(agent.lastRunAt, agent.timezone)}
              </dd>
            </div>
          </dl>
          {canEdit ? (
            <div className='flex flex-wrap gap-2'>
              <Button
                size='sm'
                variant='outline'
                disabled={update.isPending}
                onClick={() =>
                  run(
                    { enabled: !agent.enabled },
                    agent.enabled
                      ? 'Agente pausado: não roda sozinho nem pode ser mencionado. O chat direto continua.'
                      : 'Agente retomado: a rotina e as menções voltam a funcionar.',
                  )
                }
              >
                {agent.enabled ? 'Pausar agente' : 'Retomar agente'}
              </Button>
              <Button size='sm' variant='outline' onClick={() => open('edit')}>
                Editar
              </Button>
              <Button
                size='sm'
                variant='ghost'
                className='text-destructive'
                onClick={() => setRemoving(true)}
              >
                Remover
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {!hasRoutine && form === null ? (
        <p className='rounded-xl border border-dashed px-4 py-6 text-center text-muted-foreground text-sm'>
          Nenhuma rotina. O agente só roda quando alguém pede.
        </p>
      ) : null}

      {form !== null ? (
        <form
          aria-label='Rotina'
          className='space-y-4 rounded-xl border border-border/80 bg-card p-4'
          onSubmit={(event) => {
            event.preventDefault()
            save()
          }}
        >
          <fieldset
            aria-label='Tipo de rotina'
            className='m-0 flex flex-wrap gap-2 border-0 p-0'
          >
            {(
              [
                ['SCHEDULE', 'Em um horário'],
                ['EVENT', 'Quando um evento acontecer'],
              ] as const
            ).map(([value, label]) => (
              <label
                key={value}
                className='flex cursor-pointer items-center gap-2 rounded-md border p-2 text-sm has-[:checked]:border-primary'
              >
                <input
                  type='radio'
                  name='routine-trigger'
                  checked={draft.triggerType === value}
                  onChange={() =>
                    setDraft((prev) => ({ ...prev, triggerType: value }))
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
          <SteelAgentTriggerFields
            value={draft}
            events={events}
            disabled={update.isPending}
            onChange={(key, next) =>
              setDraft((prev) => ({ ...prev, [key]: next }))
            }
          />
          {form === 'create' && agent.mode === 'CHAT' ? (
            <p
              role='note'
              className='rounded-md bg-muted px-3 py-2 text-muted-foreground text-xs'
            >
              Este agente vai passar para o modo Ambos: continua conversando e
              também roda nesta rotina.
            </p>
          ) : null}
          <div className='flex flex-wrap gap-2'>
            <Button type='submit' size='sm' disabled={update.isPending}>
              {form === 'create' ? 'Criar rotina' : 'Salvar'}
            </Button>
            <Button
              type='button'
              size='sm'
              variant='ghost'
              onClick={() => setForm(null)}
            >
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}

      <AlertDialog open={removing} onOpenChange={setRemoving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover rotina?</AlertDialogTitle>
            <AlertDialogDescription>
              O agente deixa de rodar sozinho e volta a rodar só pelo botão
              “Executar agora”. O histórico de execuções é mantido.
              {keepsBoth}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <Button
              variant='destructive'
              disabled={update.isPending}
              onClick={remove}
            >
              Remover
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
