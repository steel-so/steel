'use client'

import { Cancel01Icon, PlayIcon } from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Sheet, SheetClose, SheetContent } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import {
  useCrmWorkflowRun,
  useCrmWorkflowRuns,
  useRerunCrmWorkflowRun,
  useResumeCrmWorkflowRun,
} from '@/src/hooks/use-crm-workflow'
import {
  CRM_WORKFLOW_RUN_STATUSES,
  type CrmWorkflowRunDTO,
  type CrmWorkflowRunStatus,
  type CrmWorkflowRunStepStatus,
} from '@/src/schemas/crm-workflow.schema'
import {
  WORKFLOW_RUN_STATUS_LABELS,
  WORKFLOW_STEP_STATUS_LABELS,
  workflowNodeLabel,
  workflowSkipReason,
  workflowTriggerLabel,
} from './workflow-labels'

const STATUS_COLOR: Record<CrmWorkflowRunStatus, string> = {
  PENDING: 'bg-muted text-muted-foreground',
  RUNNING: 'bg-amber-500/10 text-amber-600',
  WAITING: 'bg-sky-500/10 text-sky-600',
  COMPLETED: 'bg-emerald-500/10 text-emerald-600',
  FAILED: 'bg-rose-500/10 text-rose-600',
  CANCELED: 'bg-zinc-500/10 text-zinc-600',
  SKIPPED: 'bg-muted text-muted-foreground',
}

const STEP_COLOR: Record<CrmWorkflowRunStepStatus, string> = {
  PENDING: 'bg-muted text-muted-foreground',
  RUNNING: 'bg-amber-500/10 text-amber-600',
  COMPLETED: 'bg-emerald-500/10 text-emerald-600',
  FAILED: 'bg-rose-500/10 text-rose-600',
  SKIPPED: 'bg-muted text-muted-foreground',
}

const ALL = ''

export function WorkflowRunsDrawer({
  workspaceId,
  workflowId,
  open,
  onOpenChange,
}: {
  workspaceId: string
  workflowId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [status, setStatus] = useState<CrmWorkflowRunStatus | typeof ALL>(ALL)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [entityId, setEntityId] = useState('')
  const {
    data: runs,
    isLoading,
    refetch,
  } = useCrmWorkflowRuns(workspaceId, open ? workflowId : null, {
    status: status || undefined,
    from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
    to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
    entityId: entityId.trim() || undefined,
  })

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side='right'
        className='!w-full overflow-auto p-0 sm:!w-[480px] sm:!max-w-[480px]'
      >
        <div className='flex h-14 shrink-0 items-center gap-2 border-b px-4'>
          <span className='font-semibold text-sm'>Histórico de execuções</span>
          <SheetClose
            className='ml-auto'
            nativeButton={true}
            render={
              <Button variant='ghost' size='icon-sm' aria-label='Fechar'>
                <SteelIcon icon={Cancel01Icon} strokeWidth={2} />
              </Button>
            }
          />
        </div>
        <div className='grid grid-cols-2 gap-2 border-b p-3'>
          <select
            aria-label='Filtrar por situação'
            className='h-8 rounded-md border border-input bg-background px-2 text-xs'
            value={status}
            onChange={(e) =>
              setStatus(e.target.value as CrmWorkflowRunStatus | typeof ALL)
            }
          >
            <option value={ALL}>Todas as situações</option>
            {CRM_WORKFLOW_RUN_STATUSES.map((value) => (
              <option key={value} value={value}>
                {WORKFLOW_RUN_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
          <Input
            aria-label='Filtrar por registro'
            className='h-8 text-xs'
            placeholder='Id do registro'
            value={entityId}
            onChange={(e) => setEntityId(e.target.value)}
          />
          <Input
            aria-label='A partir de'
            type='date'
            className='h-8 text-xs'
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <Input
            aria-label='Até'
            type='date'
            className='h-8 text-xs'
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
        <div className='flex-1 space-y-2 p-3'>
          {isLoading && (
            <>
              <Skeleton className='h-16 w-full' />
              <Skeleton className='h-16 w-full' />
            </>
          )}
          {!isLoading && (!runs || runs.length === 0) && (
            <p className='py-8 text-center text-muted-foreground text-sm'>
              Nenhuma execução encontrada. Use "Testar" para disparar uma.
            </p>
          )}
          {!isLoading &&
            runs?.map((run) => (
              <RunCard
                key={run.id}
                workspaceId={workspaceId}
                workflowId={workflowId}
                run={run}
                onChanged={refetch}
              />
            ))}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function RunCard({
  workspaceId,
  workflowId,
  run,
  onChanged,
}: {
  workspaceId: string
  workflowId: string
  run: CrmWorkflowRunDTO
  onChanged: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const rerun = useRerunCrmWorkflowRun(workspaceId)

  const onRerun = async () => {
    try {
      await rerun.mutateAsync({ workflowId, runId: run.id })
      notify.success('Execução retomada a partir da etapa que falhou')
      onChanged()
    } catch (err) {
      notify.error(err, 'Não foi possível reexecutar.')
    }
  }

  return (
    <div className='rounded-lg border bg-card p-3 text-card-foreground'>
      <div className='flex flex-wrap items-center gap-2'>
        <span
          className={cn(
            'rounded-full px-2 py-0.5 font-semibold text-xs',
            STATUS_COLOR[run.status],
          )}
        >
          {WORKFLOW_RUN_STATUS_LABELS[run.status]}
        </span>
        <span className='text-muted-foreground text-xs'>
          {workflowTriggerLabel(run.triggerType)}
        </span>
        {run.version !== null && (
          <span className='text-muted-foreground text-xs'>
            versão {run.version}
          </span>
        )}
        <span className='ml-auto text-muted-foreground text-xs'>
          {new Date(run.createdAt).toLocaleString('pt-BR')}
        </span>
      </div>
      {(run.entityLabel || run.entityId) && (
        <p className='mt-1 truncate text-xs'>
          {run.entityLabel ?? run.entityId}
        </p>
      )}
      {run.outcome && (
        <p className='mt-1 text-muted-foreground text-xs'>
          Resultado: {run.outcome}
        </p>
      )}
      {run.error && (
        <p className='mt-2 rounded bg-rose-500/10 p-2 text-rose-600 text-xs'>
          {run.error}
        </p>
      )}
      <div className='mt-2 flex gap-2'>
        <Button
          size='sm'
          variant='ghost'
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? 'Ocultar etapas' : 'Ver etapas'}
        </Button>
        {run.status === 'FAILED' && (
          <Button
            size='sm'
            variant='outline'
            onClick={onRerun}
            disabled={rerun.isPending}
          >
            Reexecutar
          </Button>
        )}
      </div>
      {expanded && (
        <RunTimeline
          workspaceId={workspaceId}
          workflowId={workflowId}
          runId={run.id}
        />
      )}
      {run.status === 'WAITING' && (
        <WaitingRun
          workspaceId={workspaceId}
          workflowId={workflowId}
          run={run}
          onResolved={onChanged}
        />
      )}
    </div>
  )
}

/** The steps of one run, in order, with what each one did or why it did not. */
export function RunTimeline({
  workspaceId,
  workflowId,
  runId,
}: {
  workspaceId: string
  workflowId: string
  runId: string
}) {
  const { data, isLoading } = useCrmWorkflowRun(workspaceId, workflowId, runId)
  if (isLoading) return <Skeleton className='mt-2 h-10 w-full' />
  const steps = data?.steps ?? []
  if (steps.length === 0) {
    return (
      <p className='mt-2 text-muted-foreground text-xs'>
        Nenhuma etapa registrada.
      </p>
    )
  }
  return (
    <ol className='mt-2 space-y-1.5 border-l pl-3 text-xs'>
      {steps.map((step) => {
        const output = (step.output ?? {}) as {
          skipped?: boolean
          reason?: string
        }
        return (
          <li key={step.id} className='space-y-0.5'>
            <div className='flex items-center gap-2'>
              <span
                className={cn(
                  'rounded px-1.5 py-px text-[10px]',
                  STEP_COLOR[step.status],
                )}
              >
                {WORKFLOW_STEP_STATUS_LABELS[step.status]}
              </span>
              <span className='truncate'>
                {workflowNodeLabel(step.nodeType)}
              </span>
              {step.attempts > 1 && (
                <span className='text-muted-foreground'>
                  {step.attempts} tentativas
                </span>
              )}
              {step.finishedAt && (
                <span className='ml-auto text-muted-foreground'>
                  {new Date(step.finishedAt).toLocaleTimeString('pt-BR')}
                </span>
              )}
            </div>
            {output.skipped && (
              <p className='text-muted-foreground'>
                {workflowSkipReason(output.reason)}
              </p>
            )}
            {step.error && <p className='text-rose-600'>{step.error}</p>}
          </li>
        )
      })}
    </ol>
  )
}

/**
 * The runs list comes without steps; a waiting run loads its detail to know
 * whether it waits for a delay (shows when it continues) or for a form.
 */
function WaitingRun({
  workspaceId,
  workflowId,
  run,
  onResolved,
}: {
  workspaceId: string
  workflowId: string
  run: CrmWorkflowRunDTO
  onResolved: () => void
}) {
  const { data } = useCrmWorkflowRun(workspaceId, workflowId, run.id)
  const detailed = data ?? run
  return (
    <>
      <DelayNotice run={detailed} />
      <ResumeForm
        workspaceId={workspaceId}
        workflowId={workflowId}
        run={detailed}
        onResolved={onResolved}
      />
    </>
  )
}

/** A run paused on a "Aguardar período" step continues by itself at `resumeAt`. */
export function DelayNotice({ run }: { run: CrmWorkflowRunDTO }) {
  const step = run.steps?.find((s) => s.id === run.waitingStepId)
  const resumeAt = (step?.output as { resumeAt?: string } | null)?.resumeAt
  if (step?.nodeType !== 'delay' || !resumeAt) return null
  return (
    <p className='mt-2 text-muted-foreground text-xs'>
      Aguardando o atraso. Continua sozinha em{' '}
      {new Date(resumeAt).toLocaleString('pt-BR')}.
    </p>
  )
}

function ResumeForm({
  workspaceId,
  workflowId,
  run,
  onResolved,
}: {
  workspaceId: string
  workflowId: string
  run: CrmWorkflowRunDTO
  onResolved: () => void
}) {
  const waitingStep = run.steps?.find((s) => s.id === run.waitingStepId)
  const fields =
    (waitingStep?.output as { fields?: string[] } | null)?.fields ?? []
  const [values, setValues] = useState<Record<string, string>>({})
  const resumeRun = useResumeCrmWorkflowRun(workspaceId)

  if (fields.length === 0) return null

  const handleSubmit = async () => {
    try {
      await resumeRun.mutateAsync({
        workflowId,
        runId: run.id,
        payload: values,
      })
      notify.success('Execução retomada')
      onResolved()
    } catch (err) {
      notify.error(err, 'Não foi possível retomar a execução.')
    }
  }

  return (
    <div className='mt-3 space-y-2 rounded-md border border-sky-500/30 bg-sky-500/5 p-3'>
      <p className='font-medium text-sky-700 text-xs dark:text-sky-300'>
        Aguardando preenchimento
      </p>
      {fields.map((name) => (
        <div key={name} className='space-y-1'>
          <Label className='text-foreground text-sm'>{name}</Label>
          <Input
            value={values[name] ?? ''}
            onChange={(e) =>
              setValues((v) => ({ ...v, [name]: e.target.value }))
            }
            className='h-8'
          />
        </div>
      ))}
      <Button
        size='sm'
        onClick={handleSubmit}
        disabled={resumeRun.isPending}
        className='w-full'
      >
        <SteelIcon icon={PlayIcon} strokeWidth={2} />
        Continuar
      </Button>
    </div>
  )
}
