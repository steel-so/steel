'use client'

import { PlusSignIcon } from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useSteelAgentCatalog } from '@/src/hooks/use-steel-agents'
import { useSteelAiWorkspace } from './steel-ai-context'
import { SteelAiNewAgentModal } from './steel-ai-new-agent-modal'

/**
 * "+" beside the "Steel AI" title: a menu with "Novo agente", which opens the
 * creation modal of a conversation agent. Shown only to people the agents
 * catalog says can create (`canCreate`); the server still
 * decides, and answers the plan limit with its own message.
 */
export function SteelAiNewAgentButton() {
  const { workspaceId, slug, userId } = useSteelAiWorkspace()
  const catalog = useSteelAgentCatalog(workspaceId)
  const [open, setOpen] = useState(false)
  // The server creates only with `canCreate` (`canManage` is EDIT).
  const canCreate = catalog.data?.canCreate ?? false
  if (!canCreate || !userId) return null

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant='ghost' size='icon-sm' aria-label='Criar agente' />
          }
        >
          <SteelIcon icon={PlusSignIcon} strokeWidth={2} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='w-48'>
          <DropdownMenuItem onClick={() => setOpen(true)}>
            Novo agente
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SteelAiNewAgentModal
        open={open}
        onOpenChange={setOpen}
        workspaceId={workspaceId}
        slug={slug}
        ownerId={userId}
      />
    </>
  )
}
