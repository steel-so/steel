'use client'

import { Settings02Icon } from '@hugeicons-pro/core-stroke-rounded'
import { SteelAgentDetail } from '@/app/_components/steel-agents/steel-agent-detail'
import { SteelAgentRoutine } from '@/app/_components/steel-agents/steel-agent-routine'
import { SteelCustomAgentSettings } from '@/app/_components/steel-agents/steel-custom-agent-settings'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import type { SteelAgentDTO } from '@/types/steel-agent'

/**
 * The gear of the chat: opens the same full agent panel as the agent page
 * (visual, name, brain, instructions, mode, memories, skills, commands,
 * routines). The Steel AI system agent (ADR 0079) only gets visual, brain
 * and memories.
 */
export function SteelAiSystemAgentSettings({
  workspaceId,
  slug,
  agent,
  canEdit,
  userId,
  defaultOpen = false,
  initialTab,
  fromTemplate = false,
}: {
  workspaceId: string
  slug: string
  agent: SteelAgentDTO
  canEdit: boolean
  userId: string
  /** `?config=` of the chat link: the panel opens with the chat. */
  defaultOpen?: boolean
  initialTab?: string
  fromTemplate?: boolean
}) {
  const label = agent.isSystem ? 'Configurar o Steel AI' : 'Configurar o agente'
  return (
    <Sheet defaultOpen={defaultOpen}>
      <SheetTrigger
        render={
          <Button variant='ghost' size='icon-sm' aria-label={label}>
            <SteelIcon icon={Settings02Icon} strokeWidth={2} />
          </Button>
        }
      />
      <SheetContent className='w-full gap-0 overflow-y-auto sm:max-w-lg'>
        <SheetHeader className='pr-12'>
          <SheetTitle className='break-words'>{agent.name}</SheetTitle>
          <SheetDescription>Configurações do agente</SheetDescription>
        </SheetHeader>
        <div className='px-4 pt-2 pb-8'>
          {agent.isSystem ? (
            <SteelCustomAgentSettings
              workspaceId={workspaceId}
              slug={slug}
              agent={agent}
              canEdit={canEdit}
              routines={
                <SteelAgentRoutine workspaceId={workspaceId} agent={agent} />
              }
            />
          ) : (
            <SteelAgentDetail
              embedded
              workspaceId={workspaceId}
              slug={slug}
              agentId={agent.id}
              currentUserId={userId}
              initialTab={initialTab}
              fromTemplate={fromTemplate}
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
