'use client'

import * as React from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { notify } from '@/lib/notify'
import {
  completeCrmFollowUp,
  createCrmFollowUp,
  type FollowUpTarget,
  useCrmFollowUps,
} from '@/src/hooks/use-crm-follow-ups'
import {
  FOLLOW_UP_PRESETS,
  type FollowUpPresetId,
  followUpDueDate,
  isOverdueFollowUp,
} from '@/src/lib/crm-follow-up'

const dateTimeFmt = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
})

/** `datetime-local` value (local time) of a date. */
function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * Follow-ups of a lead or an opportunity: quick presets (amanhã, em 3 dias,
 * em 1 semana) or a custom date and time. Open ones past due are flagged; the
 * reminder worker covers them like any task.
 */
export function CrmFollowUpsSection({
  workspaceId,
  leadId,
  opportunityId,
  personId,
  companyId,
}: FollowUpTarget & {
  workspaceId: string
  personId?: string | null
  companyId?: string | null
}) {
  const { items, isLoading, refetch } = useCrmFollowUps(workspaceId, {
    leadId,
    opportunityId,
  })
  const [title, setTitle] = React.useState('')
  const [custom, setCustom] = React.useState('')
  const [busy, setBusy] = React.useState(false)

  async function schedule(dueDate: Date) {
    setBusy(true)
    const result = await createCrmFollowUp(workspaceId, {
      leadId,
      opportunityId,
      personId: personId ?? undefined,
      companyId: companyId ?? undefined,
      title: title.trim() || 'Follow-up',
      dueDate,
    })
    setBusy(false)
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível agendar o follow-up.')
      return
    }
    setTitle('')
    setCustom('')
    notify.success('Follow-up agendado.')
    await refetch()
  }

  async function handleDone(taskId: string) {
    const result = await completeCrmFollowUp(workspaceId, taskId)
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível concluir.')
      return
    }
    await refetch()
  }

  const now = new Date()

  return (
    <div className='flex flex-col gap-3' data-testid='follow-ups-section'>
      <span className='font-medium text-sm'>Follow-ups</span>
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder='Ex.: retomar a proposta'
        aria-label='Título do follow-up'
        className='h-8'
      />
      <div className='flex flex-wrap items-center gap-1'>
        {FOLLOW_UP_PRESETS.map((preset) => (
          <Button
            key={preset.id}
            size='xs'
            variant='outline'
            disabled={busy}
            onClick={() =>
              schedule(followUpDueDate(preset.id as FollowUpPresetId))
            }
          >
            {preset.label}
          </Button>
        ))}
        <Input
          type='datetime-local'
          value={custom}
          min={toLocalInput(now)}
          onChange={(e) => setCustom(e.target.value)}
          aria-label='Data e hora do follow-up'
          className='h-7 w-44'
        />
        <Button
          size='xs'
          disabled={busy || !custom}
          onClick={() => schedule(new Date(custom))}
        >
          Agendar
        </Button>
      </div>

      {isLoading ? (
        <p className='text-muted-foreground text-sm'>Carregando…</p>
      ) : items.length === 0 ? (
        <p className='text-muted-foreground text-sm'>
          Nenhum follow-up agendado.
        </p>
      ) : (
        <ul className='flex flex-col gap-1.5'>
          {items.map((task) => {
            const overdue = isOverdueFollowUp(task, now)
            const done = task.status === 'DONE'
            return (
              <li
                key={task.id}
                className='flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm'
              >
                <span
                  className={
                    done
                      ? 'flex-1 text-muted-foreground line-through'
                      : 'flex-1'
                  }
                >
                  {task.title}
                </span>
                {task.dueDate ? (
                  <span
                    className={
                      overdue
                        ? 'text-rose-600 text-xs'
                        : 'text-muted-foreground text-xs'
                    }
                  >
                    {overdue ? 'Atrasado · ' : ''}
                    {dateTimeFmt.format(new Date(task.dueDate))}
                  </span>
                ) : null}
                {done ? null : (
                  <Button
                    size='xs'
                    variant='ghost'
                    onClick={() => handleDone(task.id)}
                  >
                    Concluir
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
