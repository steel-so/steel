'use client'

import { Cancel01Icon } from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm-action'
import { Sheet, SheetClose, SheetContent } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDateTimeBr } from '@/lib/format-br'
import { notify } from '@/lib/notify'
import {
  useCrmWorkflowVersionDiff,
  useCrmWorkflowVersions,
  useRestoreCrmWorkflowVersion,
} from '@/src/hooks/use-crm-workflow'
import type {
  CrmWorkflowDefinitionDiff,
  CrmWorkflowVersionDTO,
} from '@/src/schemas/crm-workflow.schema'
import { workflowNodeLabel } from './workflow-labels'

const VERSION_STATUS_LABELS: Record<CrmWorkflowVersionDTO['status'], string> = {
  DRAFT: 'Rascunho',
  ACTIVE: 'Em uso',
  ARCHIVED: 'Anterior',
}

/** One line per change, in the words the editor uses. */
export function describeDiff(diff: CrmWorkflowDefinitionDiff): string[] {
  const lines: string[] = []
  if (diff.triggerChanged) lines.push('Gatilho alterado')
  if (diff.settingsChanged) lines.push('Nome ou descrição alterados')
  for (const node of diff.nodesAdded) {
    lines.push(`Etapa adicionada: ${workflowNodeLabel(node.type)}`)
  }
  for (const node of diff.nodesRemoved) {
    lines.push(`Etapa removida: ${workflowNodeLabel(node.type)}`)
  }
  for (const node of diff.nodesChanged) {
    lines.push(`Etapa alterada: ${workflowNodeLabel(node.type)}`)
  }
  if (diff.edgesAdded > 0) lines.push(`${diff.edgesAdded} conexão(ões) nova(s)`)
  if (diff.edgesRemoved > 0) {
    lines.push(`${diff.edgesRemoved} conexão(ões) removida(s)`)
  }
  return lines.length > 0 ? lines : ['Nenhuma diferença']
}

export function WorkflowVersionsDrawer({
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
  const { data: versions, isLoading } = useCrmWorkflowVersions(
    workspaceId,
    open ? workflowId : null,
  )
  const restore = useRestoreCrmWorkflowVersion(workspaceId)

  const onRestore = async (version: CrmWorkflowVersionDTO) => {
    try {
      await restore.mutateAsync({ workflowId, versionId: version.id })
      notify.success(
        `Versão ${version.version} copiada para o rascunho. Ative para publicar.`,
      )
      onOpenChange(false)
    } catch (err) {
      notify.error(err, 'Não foi possível restaurar a versão.')
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side='right'
        className='!w-full overflow-auto p-0 sm:!w-[480px] sm:!max-w-[480px]'
      >
        <div className='flex h-14 shrink-0 items-center gap-2 border-b px-4'>
          <span className='font-semibold text-sm'>Versões da automação</span>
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
        <div className='space-y-2 p-3'>
          {isLoading && <Skeleton className='h-16 w-full' />}
          {!isLoading && (!versions || versions.length === 0) && (
            <p className='py-8 text-center text-muted-foreground text-sm'>
              Nenhuma versão ainda.
            </p>
          )}
          {versions?.map((version, index) => (
            <VersionRow
              key={version.id}
              workspaceId={workspaceId}
              workflowId={workflowId}
              version={version}
              previous={versions[index + 1] ?? null}
              onRestore={() => onRestore(version)}
              restoring={restore.isPending}
            />
          ))}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function VersionRow({
  workspaceId,
  workflowId,
  version,
  previous,
  onRestore,
  restoring,
}: {
  workspaceId: string
  workflowId: string
  version: CrmWorkflowVersionDTO
  previous: CrmWorkflowVersionDTO | null
  onRestore: () => void
  restoring: boolean
}) {
  const [showDiff, setShowDiff] = useState(false)
  const { data: diff } = useCrmWorkflowVersionDiff(
    workspaceId,
    workflowId,
    showDiff && previous ? previous.id : null,
    showDiff ? version.id : null,
  )
  return (
    <div className='rounded-lg border bg-card p-3 text-card-foreground'>
      <div className='flex items-center gap-2'>
        <span className='font-semibold text-sm'>Versão {version.version}</span>
        <span className='rounded-full bg-muted px-2 py-0.5 text-muted-foreground text-xs'>
          {VERSION_STATUS_LABELS[version.status]}
        </span>
        <span className='ml-auto text-muted-foreground text-xs'>
          {formatDateTimeBr(version.publishedAt ?? version.createdAt)}
        </span>
      </div>
      {version.changeNote && (
        <p className='mt-2 text-sm'>{version.changeNote}</p>
      )}
      {version.restoredFromVersion !== null && (
        <p className='mt-1 text-muted-foreground text-xs'>
          Restaurada da versão {version.restoredFromVersion}
        </p>
      )}
      <div className='mt-2 flex gap-2'>
        {previous && (
          <Button
            size='sm'
            variant='outline'
            onClick={() => setShowDiff((value) => !value)}
          >
            {showDiff ? 'Ocultar mudanças' : 'O que mudou'}
          </Button>
        )}
        {version.status !== 'DRAFT' && (
          <ConfirmAction
            trigger={
              <Button size='sm' variant='outline' disabled={restoring}>
                Restaurar
              </Button>
            }
            title={`Restaurar a versão ${version.version}?`}
            description='A definição desta versão vai para o rascunho. Nada muda para quem está em execução até você ativar de novo.'
            confirmLabel='Restaurar'
            cancelLabel='Voltar'
            destructive={false}
            onConfirm={onRestore}
          />
        )}
      </div>
      {showDiff && diff && (
        <ul className='mt-2 list-disc space-y-0.5 pl-5 text-xs'>
          {describeDiff(diff).map((line, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: lines repeat when two steps of one type change
            <li key={`${index}-${line}`}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
