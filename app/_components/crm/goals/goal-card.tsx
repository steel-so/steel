'use client'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm-action'
import { cn } from '@/lib/utils'
import { PACE_LABELS } from '@/src/lib/crm-goals/progress'
import type { CrmGoalProgressDTO } from '@/types/crm-goal'
import {
  formatGoalValue,
  metricLabel,
  PACE_BAR,
  PERIODICITY_LABELS,
} from './goal-format'

export function GoalProgressBar({
  pct,
  pace,
  label,
}: {
  pct: number
  pace: CrmGoalProgressDTO['pace']
  label: string
}) {
  return (
    <div
      role='progressbar'
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(pct, 100)}
      className='h-2 w-full overflow-hidden rounded-full bg-muted'
    >
      <div
        className={cn('h-full rounded-full transition-all', PACE_BAR[pace])}
        style={{ width: `${Math.min(pct, 100)}%` }}
      />
    </div>
  )
}

/** One goal: progress bar, achieved/target, what is left and the time left. */
export function GoalCard({
  goal,
  onEdit,
  onDelete,
}: {
  goal: CrmGoalProgressDTO
  onEdit: (goal: CrmGoalProgressDTO) => void
  onDelete: (goal: CrmGoalProgressDTO) => void
}) {
  const title = goal.name || metricLabel(goal.metric)
  const owner =
    goal.scope === 'TEAM' ? `Equipe ${goal.teamName ?? ''}` : goal.ownerName
  const ended = goal.pace === 'ENDED'

  return (
    <article
      aria-label={`Meta ${title}`}
      className='flex flex-col gap-3 rounded-xl border border-border/70 bg-card p-4 shadow-xs'
    >
      <header className='flex items-start justify-between gap-2'>
        <div className='min-w-0 space-y-1'>
          <h3 className='truncate font-heading font-medium text-sm'>{title}</h3>
          <div className='flex flex-wrap items-center gap-1.5'>
            <Badge variant='secondary'>
              {goal.customStartsAt
                ? 'Período próprio'
                : PERIODICITY_LABELS[goal.periodicity]}
            </Badge>
            {owner ? (
              <span className='truncate text-muted-foreground text-xs'>
                {owner}
              </span>
            ) : null}
            {goal.name ? (
              <span className='text-muted-foreground text-xs'>
                · {metricLabel(goal.metric)}
              </span>
            ) : null}
          </div>
        </div>
        {goal.canManage ? (
          <div className='flex shrink-0 gap-1'>
            <Button
              variant='ghost'
              size='sm'
              aria-label={`Editar meta ${title}`}
              onClick={() => onEdit(goal)}
            >
              Editar
            </Button>
            <ConfirmAction
              trigger={
                <Button
                  variant='ghost'
                  size='sm'
                  aria-label={`Excluir meta ${title}`}
                >
                  Excluir
                </Button>
              }
              title='Excluir esta meta?'
              description='O histórico de períodos já fechados continua guardado.'
              onConfirm={() => onDelete(goal)}
            />
          </div>
        ) : null}
      </header>

      <div className='flex items-end justify-between gap-2'>
        <p className='font-heading font-semibold text-2xl tabular-nums tracking-tight'>
          {formatGoalValue(goal.metric, goal.achieved)}
          <span className='font-normal text-muted-foreground text-sm'>
            {' '}
            / {formatGoalValue(goal.metric, goal.target)}
          </span>
        </p>
        <span className='font-semibold text-lg tabular-nums'>{goal.pct}%</span>
      </div>

      <GoalProgressBar
        pct={goal.pct}
        pace={goal.pace}
        label={`Progresso de ${title}`}
      />

      <dl className='grid grid-cols-3 gap-2 text-xs'>
        <div>
          <dt className='text-muted-foreground'>Faltam</dt>
          <dd className='font-medium tabular-nums'>
            {formatGoalValue(goal.metric, goal.remaining)}
          </dd>
        </div>
        <div>
          <dt className='text-muted-foreground'>
            {ended ? 'Período' : 'Tempo restante'}
          </dt>
          <dd className='font-medium'>{goal.timeRemainingLabel}</dd>
        </div>
        <div>
          <dt className='text-muted-foreground'>Ritmo</dt>
          <dd className='font-medium'>{PACE_LABELS[goal.pace]}</dd>
        </div>
      </dl>

      {goal.contributors.length > 0 ? (
        <ul className='space-y-1 border-t pt-2 text-xs'>
          {goal.contributors.map((member) => (
            <li key={member.userId} className='flex justify-between gap-2'>
              <span className='truncate'>{member.name}</span>
              <span className='tabular-nums'>
                {formatGoalValue(goal.metric, member.achieved)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  )
}
