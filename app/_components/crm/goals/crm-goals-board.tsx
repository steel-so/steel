'use client'

import { useState } from 'react'
import { useIsPrivileged } from '@/app/_components/workspace/workspace-permissions'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { notify } from '@/lib/notify'
import {
  type GoalView,
  useCrmGoals,
  useDeleteCrmGoal,
} from '@/src/hooks/use-crm-goals'
import type { CrmGoalProgressDTO } from '@/types/crm-goal'
import { GoalCard } from './goal-card'
import { GoalDialog } from './goal-dialog'
import { GoalHistory, GoalRanking } from './goal-insights'

type TabKey = GoalView | 'ranking' | 'history'

const EMPTY: Record<GoalView, string> = {
  mine: 'Você ainda não tem metas. Crie a primeira em "Nova meta".',
  team: 'Nenhuma meta de equipe por aqui. Quem é gestor cria metas para as equipes.',
  all: 'Nenhuma meta no workspace ainda.',
}

function GoalGrid({
  workspaceId,
  view,
  onEdit,
}: {
  workspaceId: string
  view: GoalView
  onEdit: (goal: CrmGoalProgressDTO) => void
}) {
  const { data, isLoading } = useCrmGoals(workspaceId, view)
  const remove = useDeleteCrmGoal(workspaceId)

  async function handleDelete(goal: CrmGoalProgressDTO) {
    try {
      await remove.mutateAsync(goal.id)
      notify.success('Meta excluída')
    } catch (error) {
      notify.error(error)
    }
  }

  if (isLoading) {
    return (
      <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-3'>
        <Skeleton className='h-44' />
        <Skeleton className='h-44' />
        <Skeleton className='h-44' />
      </div>
    )
  }
  if (!data || data.length === 0) {
    return (
      <p className='py-12 text-center text-muted-foreground text-sm'>
        {EMPTY[view]}
      </p>
    )
  }
  return (
    <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-3'>
      {data.map((goal) => (
        <GoalCard
          key={goal.id}
          goal={goal}
          onEdit={onEdit}
          onDelete={handleDelete}
        />
      ))}
    </div>
  )
}

/** CRM > Metas: my goals, team goals, ranking and the history of periods. */
export function CrmGoalsBoard({ workspaceId }: { workspaceId: string }) {
  const isPrivileged = useIsPrivileged()
  const [tab, setTab] = useState<TabKey>('mine')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<CrmGoalProgressDTO | null>(null)

  function openCreate() {
    setEditing(null)
    setDialogOpen(true)
  }
  function openEdit(goal: CrmGoalProgressDTO) {
    setEditing(goal)
    setDialogOpen(true)
  }

  return (
    <div className='mx-auto w-full max-w-6xl space-y-5'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <Tabs
          value={tab}
          onValueChange={(value) => value && setTab(value as TabKey)}
        >
          <TabsList>
            <TabsTrigger value='mine'>Minhas metas</TabsTrigger>
            <TabsTrigger value='team'>Metas da equipe</TabsTrigger>
            {isPrivileged ? <TabsTrigger value='all'>Todas</TabsTrigger> : null}
            <TabsTrigger value='ranking'>Ranking</TabsTrigger>
            <TabsTrigger value='history'>Histórico</TabsTrigger>
          </TabsList>
        </Tabs>
        <Button onClick={openCreate}>Nova meta</Button>
      </div>

      {tab === 'ranking' ? (
        <GoalRanking workspaceId={workspaceId} />
      ) : tab === 'history' ? (
        <GoalHistory workspaceId={workspaceId} />
      ) : (
        <GoalGrid workspaceId={workspaceId} view={tab} onEdit={openEdit} />
      )}

      <GoalDialog
        workspaceId={workspaceId}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        goal={editing}
        isPrivileged={isPrivileged}
      />
    </div>
  )
}
