'use client'

import { KanbanIcon, Table01Icon } from '@hugeicons-pro/core-stroke-rounded'
import { useCallback, useState } from 'react'
import { CRM_TABLE_TOUR_ANCHORS } from '@/app/_components/crm/records/crm-record-table'
import { CrmResourceTable } from '@/app/_components/crm/records/crm-resource-table'
import type { GridColumn } from '@/app/_components/crm/table/grid'
import { CrmKanbanView } from '@/app/_components/crm/table/kanban-view'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { notify } from '@/lib/notify'
import {
  updateCrmResource,
  useCrmResourceList,
} from '@/src/hooks/use-crm-resource-list'
import {
  type LookupKind,
  useCrmWorkspaceLookups,
} from '@/src/hooks/use-crm-workspace-lookups'
import { isOverdueFollowUp } from '@/src/lib/crm-follow-up'
import type {
  CrmTaskDTO,
  CrmTaskKindDTO,
  CrmTaskStatusDTO,
} from '@/types/crm-task'

const LOOKUP_KINDS: LookupKind[] = [
  'companies',
  'people',
  'opportunities',
  'users',
]

const TASK_STATUSES: CrmTaskStatusDTO[] = ['TODO', 'IN_PROGRESS', 'DONE']

const STATUS_STYLES: Record<CrmTaskStatusDTO, string> = {
  TODO: 'bg-slate-500/15 text-slate-600',
  IN_PROGRESS: 'bg-blue-500/15 text-blue-600',
  DONE: 'bg-emerald-500/15 text-emerald-600',
}

const STATUS_LABEL: Record<CrmTaskStatusDTO, string> = {
  TODO: 'A fazer',
  IN_PROGRESS: 'Em andamento',
  DONE: 'Concluído',
}

const TASK_KINDS: CrmTaskKindDTO[] = ['TASK', 'FOLLOW_UP', 'MEETING']

const KIND_LABEL: Record<CrmTaskKindDTO, string> = {
  TASK: 'Tarefa',
  FOLLOW_UP: 'Follow-up',
  MEETING: 'Reunião',
}

const KANBAN_COLUMNS = TASK_STATUSES.map((status) => ({
  value: status,
  label: STATUS_LABEL[status],
  className: STATUS_STYLES[status],
}))

const LIST_KEYS = [
  'title',
  'status',
  'kind',
  'dueDate',
  'assigneeId',
  'companyId',
  'personId',
  'opportunityId',
]

const COLUMNS: GridColumn[] = [
  {
    key: 'title',
    header: 'Título',
    kind: 'text',
    required: true,
    primary: true,
    placeholder: 'Ligar para o cliente',
  },
  {
    key: 'status',
    header: 'Status',
    kind: 'select',
    defaultValue: 'TODO',
    options: TASK_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] })),
    optionStyles: STATUS_STYLES,
  },
  {
    key: 'kind',
    header: 'Tipo',
    kind: 'select',
    defaultValue: 'TASK',
    options: TASK_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] })),
  },
  { key: 'dueDate', header: 'Prazo', kind: 'date' },
  {
    key: 'assigneeId',
    header: 'Responsável',
    kind: 'relation',
    relationKind: 'users',
    clearable: true,
  },
  {
    key: 'companyId',
    header: 'Empresa',
    kind: 'relation',
    relationKind: 'companies',
    clearable: true,
  },
  {
    key: 'personId',
    header: 'Pessoa',
    kind: 'relation',
    relationKind: 'people',
    clearable: true,
  },
  {
    key: 'opportunityId',
    header: 'Oportunidade',
    kind: 'relation',
    relationKind: 'opportunities',
    clearable: true,
  },
  {
    key: 'body',
    header: 'Conteúdo',
    kind: 'richtext',
    placeholder: 'Detalhes…',
  },
  {
    key: 'createdById',
    header: 'Criado por',
    kind: 'relation',
    relationKind: 'users',
    readonly: true,
  },
  {
    key: 'updatedById',
    header: 'Atualizado por',
    kind: 'relation',
    relationKind: 'users',
    readonly: true,
  },
  { key: 'createdAt', header: 'Criado em', kind: 'readonly-date' },
  { key: 'updatedAt', header: 'Última atualização', kind: 'readonly-date' },
]

export function CrmTasksTable({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const { items, isLoading, error, isRetrying, refetch } =
    useCrmResourceList<CrmTaskDTO>(workspaceId, 'tasks')
  const { lookups } = useCrmWorkspaceLookups(workspaceId, LOOKUP_KINDS)
  const [view, setView] = useState<'table' | 'kanban'>('table')
  const [onlyOverdue, setOnlyOverdue] = useState(false)
  const overdueOnly = useCallback(
    (task: CrmTaskDTO) => isOverdueFollowUp(task, new Date()),
    [],
  )

  const moveTask = async (
    task: CrmTaskDTO,
    status: string,
    replace: (row: CrmTaskDTO) => void,
  ) => {
    const result = await updateCrmResource<CrmTaskDTO>(
      workspaceId,
      'tasks',
      task.id,
      { status },
    )
    if (!result.ok || !result.data) {
      notify.error(result.message ?? 'Não foi possível mover a tarefa.')
      replace({ ...task })
      return
    }
    replace(result.data)
  }

  return (
    <CrmResourceTable
      workspaceId={workspaceId}
      slug={slug}
      resource='tasks'
      title='Tarefas'
      noun={{ singular: 'tarefa', plural: 'tarefas' }}
      columns={COLUMNS}
      listKeys={LIST_KEYS}
      lookups={lookups}
      items={items}
      isLoading={isLoading}
      error={error}
      retrying={isRetrying}
      refetch={refetch}
      searchPlaceholder='Buscar tarefas…'
      emptyLabel='Você ainda não tem tarefas.'
      newLabel='Nova tarefa'
      panel={{}}
      rowFilter={onlyOverdue ? overdueOnly : undefined}
      activeFilters={onlyOverdue ? 1 : 0}
      onClearFilters={() => setOnlyOverdue(false)}
      tourAnchors={CRM_TABLE_TOUR_ANCHORS}
      options={
        <>
          <Button
            size='sm'
            variant={onlyOverdue ? 'default' : 'outline'}
            aria-pressed={onlyOverdue}
            onClick={() => setOnlyOverdue((current) => !current)}
          >
            Follow-ups atrasados
          </Button>
          <div
            data-tour='crm-table-views'
            className='flex items-center gap-0.5 rounded-md border p-0.5'
          >
            <Button
              type='button'
              variant={view === 'table' ? 'secondary' : 'ghost'}
              size='icon-sm'
              onClick={() => setView('table')}
              aria-label='Visualizar em tabela'
            >
              <SteelIcon icon={Table01Icon} strokeWidth={2} />
            </Button>
            <Button
              type='button'
              variant={view === 'kanban' ? 'secondary' : 'ghost'}
              size='icon-sm'
              onClick={() => setView('kanban')}
              aria-label='Visualizar em kanban'
            >
              <SteelIcon icon={KanbanIcon} strokeWidth={2} />
            </Button>
          </div>
        </>
      }
      alternateView={
        view === 'kanban'
          ? ({ rows, select, replace }) => (
              <CrmKanbanView
                items={rows}
                groupByKey='status'
                columns={KANBAN_COLUMNS}
                onCardClick={select}
                onMove={(id, status) => {
                  const task = rows.find((row) => row.id === id)
                  if (task) void moveTask(task, status, replace)
                }}
                renderCard={(task) => (
                  <div className='flex flex-col gap-1'>
                    <span className='truncate font-medium'>{task.title}</span>
                    {task.dueDate ? (
                      <span className='truncate text-muted-foreground text-xs'>
                        {new Date(task.dueDate).toLocaleDateString('pt-BR')}
                      </span>
                    ) : null}
                  </div>
                )}
              />
            )
          : undefined
      }
    />
  )
}
