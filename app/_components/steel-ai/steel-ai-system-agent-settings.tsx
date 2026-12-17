'use client'

import { Settings02Icon } from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { SteelAgentAvatarEditor } from '@/app/_components/steel-agents/steel-agent-avatar-editor'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { notify } from '@/lib/notify'
import { useSteelAiCapabilities } from '@/src/hooks/use-steel-ai'
import { useUpdateSteelAgent } from '@/src/hooks/use-steel-agents'
import {
  type AgentAvatarConfig,
  readAgentAvatarConfig,
} from '@/src/lib/steel-agents/avatar'
import type { SteelAgentDTO } from '@/types/steel-agent'
import { SteelAiModelPicker } from './steel-ai-model-picker'

/**
 * Restricted settings of the Steel AI system agent (ADR 0079): only avatar
 * and model change, so the request carries just those two fields (name,
 * instructions and trigger belong to the system and would be refused).
 */
export function SteelAiSystemAgentSettings({
  workspaceId,
  agent,
}: {
  workspaceId: string
  agent: SteelAgentDTO
}) {
  const update = useUpdateSteelAgent(workspaceId, agent.id)
  const capabilities = useSteelAiCapabilities(workspaceId)
  const models = capabilities.data?.models ?? []
  const [modelKey, setModelKey] = useState<string | null>(agent.modelKey)
  const savedAvatar = JSON.stringify(readAgentAvatarConfig(agent.avatarConfig))
  const [avatar, setAvatar] = useState<AgentAvatarConfig>(() =>
    readAgentAvatarConfig(agent.avatarConfig),
  )
  const dirty =
    modelKey !== agent.modelKey || JSON.stringify(avatar) !== savedAvatar

  async function save() {
    try {
      await update.mutateAsync({ avatarConfig: { ...avatar }, modelKey })
      notify.success('Steel AI salvo.')
    } catch (error) {
      notify.error(error)
    }
  }

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='Configurar o Steel AI'
          >
            <SteelIcon icon={Settings02Icon} strokeWidth={2} />
          </Button>
        }
      />
      <PopoverContent
        align='end'
        className='max-h-[80vh] w-96 max-w-[calc(100vw-2rem)] gap-4 overflow-y-auto p-4'
      >
        <PopoverHeader>
          <PopoverTitle>Steel AI</PopoverTitle>
        </PopoverHeader>
        <form
          className='space-y-4'
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <SteelAgentAvatarEditor value={avatar} onChange={setAvatar} />
          {models.length > 0 ? (
            <div className='space-y-1'>
              <p className='font-medium text-sm'>Modelo</p>
              <SteelAiModelPicker
                models={models}
                value={modelKey ?? capabilities.data?.modelKey ?? null}
                onChange={setModelKey}
                className='h-9 w-fit border px-3'
              />
            </div>
          ) : null}
          <Button type='submit' size='sm' disabled={update.isPending || !dirty}>
            Salvar
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  )
}
