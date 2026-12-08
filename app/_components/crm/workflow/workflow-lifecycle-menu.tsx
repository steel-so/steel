'use client'

import { MoreHorizontalIcon } from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm-action'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { notify } from '@/lib/notify'
import {
  type CrmWorkflowLifecycleAction,
  useCrmWorkflowLifecycle,
} from '@/src/hooks/use-crm-workflow'
import type { CrmWorkflowDTO } from '@/src/schemas/crm-workflow.schema'

/**
 * Status changes of an automation: pause (keeping or holding the runs in
 * flight), resume, duplicate, archive, cancel (irreversible) and the version
 * history. Only people allowed to change the status see the actions work; the
 * server answers 403 to everyone else and the toast says so.
 */
export function WorkflowLifecycleMenu({
  workspaceId,
  workflow,
  onShowVersions,
  onDuplicated,
}: {
  workspaceId: string
  workflow: Pick<CrmWorkflowDTO, 'id' | 'status' | 'archivedAt'>
  onShowVersions: () => void
  onDuplicated?: (workflowId: string) => void
}) {
  const lifecycle = useCrmWorkflowLifecycle(workspaceId)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const canceled = workflow.status === 'CANCELED'

  const run = async (
    command: CrmWorkflowLifecycleAction,
    success: string,
    failure: string,
  ) => {
    try {
      const result = await lifecycle.mutateAsync({
        workflowId: workflow.id,
        ...command,
      })
      notify.success(success)
      if (command.action === 'duplicate') onDuplicated?.(result.id)
    } catch (err) {
      notify.error(err, failure)
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          nativeButton={true}
          render={
            <Button
              size='sm'
              variant='ghost'
              aria-label='Mais ações da automação'
            >
              <SteelIcon icon={MoreHorizontalIcon} strokeWidth={2} />
            </Button>
          }
        />
        <DropdownMenuContent align='end' className='w-[300px]'>
          {workflow.status === 'ACTIVE' && (
            <>
              <DropdownMenuItem
                onClick={() =>
                  run(
                    { action: 'pause', inFlight: 'KEEP' },
                    'Automação pausada. As execuções em andamento continuam.',
                    'Não foi possível pausar a automação.',
                  )
                }
              >
                Pausar (as em andamento continuam)
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() =>
                  run(
                    { action: 'pause', inFlight: 'HOLD' },
                    'Automação pausada. As execuções em andamento aguardam a retomada.',
                    'Não foi possível pausar a automação.',
                  )
                }
              >
                Pausar e segurar as em andamento
              </DropdownMenuItem>
            </>
          )}
          {workflow.status === 'PAUSED' && (
            <DropdownMenuItem
              onClick={() =>
                run(
                  { action: 'resume' },
                  'Automação retomada.',
                  'Não foi possível retomar a automação.',
                )
              }
            >
              Retomar
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onClick={() =>
              run(
                { action: 'duplicate' },
                'Cópia criada como rascunho.',
                'Não foi possível duplicar a automação.',
              )
            }
          >
            Duplicar
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onShowVersions}>
            Versões
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              run(
                { action: 'archive', archived: !workflow.archivedAt },
                workflow.archivedAt
                  ? 'Automação desarquivada.'
                  : 'Automação arquivada.',
                'Não foi possível arquivar a automação.',
              )
            }
          >
            {workflow.archivedAt ? 'Desarquivar' : 'Arquivar'}
          </DropdownMenuItem>
          {!canceled && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className='text-destructive'
                onClick={() => setConfirmCancel(true)}
              >
                Cancelar automação
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmAction
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title='Cancelar esta automação?'
        description='Não dá para desfazer. As execuções pendentes e em espera são encerradas e a automação não pode mais ser editada nem ativada. O histórico fica guardado.'
        confirmLabel='Cancelar automação'
        cancelLabel='Voltar'
        pending={lifecycle.isPending}
        onConfirm={() =>
          run(
            { action: 'cancel' },
            'Automação cancelada.',
            'Não foi possível cancelar a automação.',
          )
        }
      />
    </>
  )
}
