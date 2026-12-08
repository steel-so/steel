'use client'

import { useState } from 'react'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  useCrmGoalHistory,
  useCrmGoalRanking,
  useCrmGoals,
} from '@/src/hooks/use-crm-goals'
import type { GoalMetricKey } from '@/src/lib/crm-goals/metrics'
import type { GoalPeriodicity } from '@/src/lib/crm-goals/period'
import type { CrmGoalStreakDTO } from '@/types/crm-goal'
import { GoalProgressBar } from './goal-card'
import {
  formatGoalValue,
  METRIC_OPTIONS,
  metricLabel,
  PERIODICITY_OPTIONS,
} from './goal-format'

const ALL_GOALS = 'all'

function PickSelect<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div className='flex items-center gap-2'>
      <label htmlFor={id} className='text-muted-foreground text-xs'>
        {label}
      </label>
      <Select value={value} onValueChange={(v) => v && onChange(v as T)}>
        <SelectTrigger id={id} className='w-52'>
          <SelectValue>
            {options.find((option) => option.value === value)?.label}
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  )
}

/** Everyone's result on one metric in the current period. */
export function GoalRanking({ workspaceId }: { workspaceId: string }) {
  const [metric, setMetric] = useState<GoalMetricKey>('SALES_VALUE')
  const [periodicity, setPeriodicity] = useState<GoalPeriodicity>('MONTHLY')
  const { data, isLoading } = useCrmGoalRanking(
    workspaceId,
    metric,
    periodicity,
  )

  return (
    <section aria-label='Ranking' className='space-y-4'>
      <div className='flex flex-wrap gap-4'>
        <PickSelect
          id='ranking-metric'
          label='Tipo'
          value={metric}
          options={METRIC_OPTIONS}
          onChange={setMetric}
        />
        <PickSelect
          id='ranking-periodicity'
          label='Período'
          value={periodicity}
          options={PERIODICITY_OPTIONS}
          onChange={setPeriodicity}
        />
      </div>

      {isLoading ? (
        <Skeleton className='h-40 w-full' />
      ) : !data || data.rows.length === 0 ? (
        <p className='py-10 text-center text-muted-foreground text-sm'>
          Ninguém pontuou em {metricLabel(metric).toLowerCase()} neste período
          ainda.
        </p>
      ) : (
        <div className='overflow-hidden rounded-lg border'>
          <table className='w-full text-sm'>
            <thead className='bg-muted/40 text-muted-foreground text-xs'>
              <tr>
                <th className='w-12 px-3 py-2 text-left font-medium'>#</th>
                <th className='px-3 py-2 text-left font-medium'>Vendedor</th>
                <th className='px-3 py-2 text-right font-medium'>Realizado</th>
                <th className='px-3 py-2 text-right font-medium'>Meta</th>
                <th className='px-3 py-2 text-left font-medium'>Atingimento</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row, index) => (
                <tr key={row.userId} className='border-t'>
                  <td className='px-3 py-2 tabular-nums'>{index + 1}</td>
                  <td className='px-3 py-2'>{row.name}</td>
                  <td className='px-3 py-2 text-right font-semibold tabular-nums'>
                    {formatGoalValue(metric, row.achieved)}
                  </td>
                  <td className='px-3 py-2 text-right text-muted-foreground tabular-nums'>
                    {row.target === null
                      ? '—'
                      : formatGoalValue(metric, row.target)}
                  </td>
                  <td className='px-3 py-2'>
                    {row.pct === null ? (
                      <span className='text-muted-foreground'>—</span>
                    ) : (
                      <div className='flex items-center gap-2'>
                        <div className='w-28'>
                          <GoalProgressBar
                            pct={row.pct}
                            pace={row.pct >= 100 ? 'DONE' : 'ON_TRACK'}
                            label={`Atingimento de ${row.name}`}
                          />
                        </div>
                        <span className='w-10 text-xs tabular-nums'>
                          {row.pct}%
                        </span>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function StreakSummary({ streak }: { streak: CrmGoalStreakDTO }) {
  const rate = streak.total
    ? Math.round((streak.reached / streak.total) * 100)
    : 0
  return (
    <dl className='grid grid-cols-2 gap-3 sm:grid-cols-4'>
      {[
        ['Períodos fechados', streak.total],
        ['Metas batidas', streak.reached],
        ['Taxa de cumprimento', `${rate}%`],
        ['Sequência atual', `${streak.current} (melhor ${streak.best})`],
      ].map(([label, value]) => (
        <div
          key={label}
          className='rounded-xl border border-border/70 bg-card p-3'
        >
          <dt className='text-muted-foreground text-xs'>{label}</dt>
          <dd className='font-heading font-semibold text-lg tabular-nums'>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
  timeZone: 'America/Sao_Paulo',
})

/** Closed periods with the target, result and streaks, per goal and user. */
export function GoalHistory({ workspaceId }: { workspaceId: string }) {
  const [goalId, setGoalId] = useState(ALL_GOALS)
  const goals = useCrmGoals(workspaceId, 'all')
  const { data, isLoading } = useCrmGoalHistory(
    workspaceId,
    goalId === ALL_GOALS ? null : goalId,
  )

  const options = [
    { value: ALL_GOALS, label: 'Todas as metas' },
    ...(goals.data ?? []).map((goal) => ({
      value: goal.id,
      label: `${goal.name || metricLabel(goal.metric)}${goal.ownerName ? ` · ${goal.ownerName}` : ''}`,
    })),
  ]

  return (
    <section aria-label='Histórico' className='space-y-4'>
      <PickSelect
        id='history-goal'
        label='Meta'
        value={goalId}
        options={options}
        onChange={setGoalId}
      />

      {isLoading ? (
        <Skeleton className='h-40 w-full' />
      ) : !data || data.results.length === 0 ? (
        <p className='py-10 text-center text-muted-foreground text-sm'>
          Nenhum período fechado ainda. O histórico começa quando o primeiro
          período de uma meta termina.
        </p>
      ) : (
        <>
          <StreakSummary streak={data.streak} />

          <div className='overflow-hidden rounded-lg border'>
            <table className='w-full text-sm'>
              <thead className='bg-muted/40 text-muted-foreground text-xs'>
                <tr>
                  <th className='px-3 py-2 text-left font-medium'>Período</th>
                  <th className='px-3 py-2 text-left font-medium'>Meta</th>
                  <th className='px-3 py-2 text-right font-medium'>Alvo</th>
                  <th className='px-3 py-2 text-right font-medium'>
                    Realizado
                  </th>
                  <th className='px-3 py-2 text-left font-medium'>%</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((result) => (
                  <tr key={result.id} className='border-t'>
                    <td className='px-3 py-2 tabular-nums'>
                      {dateFormat.format(new Date(result.periodStart))}
                    </td>
                    <td className='px-3 py-2'>{metricLabel(result.metric)}</td>
                    <td className='px-3 py-2 text-right tabular-nums'>
                      {formatGoalValue(result.metric, result.target)}
                    </td>
                    <td className='px-3 py-2 text-right tabular-nums'>
                      {formatGoalValue(result.metric, result.achieved)}
                    </td>
                    <td className='px-3 py-2'>
                      <div className='flex items-center gap-2'>
                        <div className='w-24'>
                          <GoalProgressBar
                            pct={result.pct}
                            pace={result.reached ? 'DONE' : 'BEHIND'}
                            label={`Atingimento em ${dateFormat.format(new Date(result.periodStart))}`}
                          />
                        </div>
                        <span className='w-10 text-xs tabular-nums'>
                          {result.pct}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.perUser.length > 0 ? (
            <div className='overflow-hidden rounded-lg border'>
              <table className='w-full text-sm'>
                <thead className='bg-muted/40 text-muted-foreground text-xs'>
                  <tr>
                    <th className='px-3 py-2 text-left font-medium'>
                      Vendedor
                    </th>
                    <th className='px-3 py-2 text-right font-medium'>
                      Batidas
                    </th>
                    <th className='px-3 py-2 text-right font-medium'>
                      Sequência
                    </th>
                    <th className='px-3 py-2 text-right font-medium'>Melhor</th>
                  </tr>
                </thead>
                <tbody>
                  {data.perUser.map((user) => (
                    <tr key={user.userId} className='border-t'>
                      <td className='px-3 py-2'>{user.name}</td>
                      <td className='px-3 py-2 text-right tabular-nums'>
                        {user.reached}/{user.total}
                      </td>
                      <td className='px-3 py-2 text-right tabular-nums'>
                        {user.current}
                      </td>
                      <td className='px-3 py-2 text-right tabular-nums'>
                        {user.best}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}
