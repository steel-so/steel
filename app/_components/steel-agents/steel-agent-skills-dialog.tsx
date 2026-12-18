'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { notify } from '@/lib/notify'
import {
  useSteelAgentCatalog,
  useUpdateSteelAgent,
} from '@/src/hooks/use-steel-agents'
import type { SteelAgentDTO } from '@/types/steel-agent'
import {
  SteelAgentToolPicker,
  type SteelAgentToolSelection,
} from './steel-agent-tool-picker'

function SkillsForm({
  workspaceId,
  agent,
  canEdit,
  onClose,
}: {
  workspaceId: string
  agent: Pick<SteelAgentDTO, 'id' | 'tools'>
  canEdit: boolean
  onClose: () => void
}) {
  const catalog = useSteelAgentCatalog(workspaceId)
  const update = useUpdateSteelAgent(workspaceId, agent.id)
  const [tools, setTools] = useState<SteelAgentToolSelection[]>(() =>
    agent.tools.map((tool) => ({ toolName: tool.toolName, mode: tool.mode })),
  )
  const initial = JSON.stringify(
    agent.tools.map((tool) => [tool.toolName, tool.mode]),
  )
  const dirty =
    JSON.stringify(tools.map((tool) => [tool.toolName, tool.mode])) !== initial

  async function save() {
    try {
      await update.mutateAsync({ tools })
      notify.success('Habilidades salvas.')
      onClose()
    } catch (error) {
      notify.error(error)
    }
  }

  return (
    <>
      <div className='max-h-[60vh] overflow-y-auto pr-1'>
        {catalog.isLoading ? (
          <Skeleton className='h-32 rounded-xl' aria-hidden />
        ) : catalog.data ? (
          <SteelAgentToolPicker
            tools={catalog.data.tools}
            value={tools}
            onChange={setTools}
            disabled={!canEdit || update.isPending}
            autoAllowedTools={catalog.data.autoAllowedTools}
          />
        ) : (
          <p className='text-destructive text-sm'>
            Não foi possível carregar as habilidades.
          </p>
        )}
      </div>
      <DialogFooter>
        <Button type='button' variant='outline' onClick={onClose}>
          {canEdit ? 'Cancelar' : 'Fechar'}
        </Button>
        {canEdit ? (
          <Button
            type='button'
            disabled={!dirty || update.isPending}
            onClick={save}
          >
            Salvar
          </Button>
        ) : null}
      </DialogFooter>
    </>
  )
}

/**
 * "Habilidades" of the agent panel: the tools the agent may call, in a modal
 * over the panel (the picker is long, so it never takes a screen of its own).
 */
export function SteelAgentSkillsDialog({
  workspaceId,
  agent,
  canEdit,
  open,
  onOpenChange,
}: {
  workspaceId: string
  agent: Pick<SteelAgentDTO, 'id' | 'tools'>
  canEdit: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-2xl'>
        <DialogHeader>
          <DialogTitle>Habilidades</DialogTitle>
          <DialogDescription>
            O que o agente pode fazer. Leituras rodam sempre; escritas são
            “Automática” ou “Requer aprovação”, e exclusões sempre pedem
            aprovação.
          </DialogDescription>
        </DialogHeader>
        <SkillsForm
          workspaceId={workspaceId}
          agent={agent}
          canEdit={canEdit}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}
