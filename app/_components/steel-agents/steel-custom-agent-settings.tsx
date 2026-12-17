'use client'

import { useState } from 'react'
import { SteelAiMemoryPage } from '@/app/_components/steel-ai-memory/steel-ai-memory-page'
import { SteelAiModelSearchPicker } from '@/app/_components/steel-ai/steel-ai-model-search-picker'
import { SteelAiSkillsPage } from '@/app/_components/steel-ai-skills/steel-ai-skills-page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/lib/notify'
import { useSteelAiCapabilities } from '@/src/hooks/use-steel-ai'
import {
  type SteelAgentInput,
  useUpdateSteelAgent,
} from '@/src/hooks/use-steel-agents'
import {
  type AgentAvatarConfig,
  readAgentAvatarConfig,
} from '@/src/lib/steel-agents/avatar'
import type { SteelAgentDTO } from '@/types/steel-agent'
import { SteelAgentAvatarEditor } from './steel-agent-avatar-editor'

export const CUSTOM_AGENT_TABS = [
  { id: 'visual', label: 'Visual' },
  { id: 'identity', label: 'Identidade' },
  { id: 'model', label: 'Cérebro' },
  { id: 'instructions', label: 'Instruções' },
  { id: 'memory', label: 'Memória' },
  { id: 'skills', label: 'Habilidades' },
  { id: 'routines', label: 'Rotinas' },
] as const

export type CustomAgentTab = (typeof CUSTOM_AGENT_TABS)[number]['id']

/** Only a known tab opens from the URL; anything else opens the first. */
export function resolveCustomAgentTab(tab: string | undefined): CustomAgentTab {
  return CUSTOM_AGENT_TABS.find((known) => known.id === tab)?.id ?? 'visual'
}

/** One section of the settings: a form with its own "Salvar". */
function Section({
  title,
  hint,
  pending,
  dirty,
  onSave,
  children,
}: {
  title: string
  hint?: string
  pending: boolean
  dirty: boolean
  onSave: () => void
  children: React.ReactNode
}) {
  return (
    <form
      className='space-y-4'
      onSubmit={(event) => {
        event.preventDefault()
        onSave()
      }}
    >
      <div className='space-y-0.5'>
        <h2 className='font-medium text-sm'>{title}</h2>
        {hint ? <p className='text-muted-foreground text-xs'>{hint}</p> : null}
      </div>
      {children}
      <Button type='submit' size='sm' disabled={pending || !dirty}>
        Salvar
      </Button>
    </form>
  )
}

/**
 * Settings of a custom agent: each tab reuses the screen that already exists
 * for the thing it edits (memory, skills, routines), filtered by this agent.
 */
export function SteelCustomAgentSettings({
  workspaceId,
  slug,
  agent,
  canEdit,
  initialTab,
  routines,
}: {
  workspaceId: string
  slug: string
  agent: SteelAgentDTO
  canEdit: boolean
  initialTab?: string
  /** The existing runs / versions / simulations / config tabs. */
  routines: React.ReactNode
}) {
  const update = useUpdateSteelAgent(workspaceId, agent.id)
  const capabilities = useSteelAiCapabilities(workspaceId)
  const models = capabilities.data?.models ?? []
  const [name, setName] = useState(agent.name)
  const [description, setDescription] = useState(agent.description ?? '')
  const [instructions, setInstructions] = useState(agent.instructions)
  const [modelKey, setModelKey] = useState<string | null>(agent.modelKey)
  const savedAvatar = JSON.stringify(readAgentAvatarConfig(agent.avatarConfig))
  const [avatar, setAvatar] = useState<AgentAvatarConfig>(() =>
    readAgentAvatarConfig(agent.avatarConfig),
  )

  async function save(patch: Partial<SteelAgentInput>) {
    try {
      await update.mutateAsync(patch)
      notify.success('Agente salvo.')
    } catch (error) {
      notify.error(error)
    }
  }

  return (
    <Tabs defaultValue={resolveCustomAgentTab(initialTab)}>
      <TabsList className='flex-wrap'>
        {CUSTOM_AGENT_TABS.map((tab) => (
          <TabsTrigger key={tab.id} value={tab.id}>
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>

      <TabsContent value='visual' className='pt-3'>
        <Section
          title='Visual'
          hint='Formato, cor e olhos do agente na lista e no chat.'
          pending={update.isPending}
          dirty={canEdit && JSON.stringify(avatar) !== savedAvatar}
          onSave={() => save({ avatarConfig: { ...avatar } })}
        >
          <SteelAgentAvatarEditor
            value={avatar}
            onChange={setAvatar}
            disabled={!canEdit}
          />
        </Section>
      </TabsContent>

      <TabsContent value='identity' className='pt-3'>
        <Section
          title='Identidade'
          pending={update.isPending}
          dirty={
            canEdit &&
            name.trim().length > 0 &&
            (name !== agent.name || description !== (agent.description ?? ''))
          }
          onSave={() =>
            save({ name: name.trim(), description: description.trim() || null })
          }
        >
          <div className='grid gap-2'>
            <Label htmlFor='agent-name'>Nome</Label>
            <Input
              id='agent-name'
              value={name}
              maxLength={80}
              disabled={!canEdit}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className='grid gap-2'>
            <Label htmlFor='agent-description'>Descrição</Label>
            <Textarea
              id='agent-description'
              value={description}
              rows={2}
              disabled={!canEdit}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
        </Section>
      </TabsContent>

      <TabsContent value='model' className='pt-3'>
        <Section
          title='Cérebro'
          hint='O modelo de IA usado nas conversas deste agente.'
          pending={update.isPending}
          dirty={canEdit && modelKey !== agent.modelKey}
          onSave={() => save({ modelKey })}
        >
          {models.length > 0 ? (
            <SteelAiModelSearchPicker
              models={models}
              defaultKey={capabilities.data?.modelKey ?? null}
              value={modelKey}
              onChange={setModelKey}
              disabled={!canEdit}
              align='start'
              className='h-9 w-fit border px-3'
            />
          ) : (
            <p className='text-muted-foreground text-sm'>
              Nenhum modelo habilitado: o agente usa o padrão do workspace.
            </p>
          )}
        </Section>
      </TabsContent>

      <TabsContent value='instructions' className='pt-3'>
        <Section
          title='Instruções'
          hint='Como o agente deve se comportar e responder.'
          pending={update.isPending}
          dirty={
            canEdit &&
            instructions.trim().length > 0 &&
            instructions !== agent.instructions
          }
          onSave={() => save({ instructions: instructions.trim() })}
        >
          <Textarea
            aria-label='Instruções'
            value={instructions}
            rows={10}
            disabled={!canEdit}
            onChange={(event) => setInstructions(event.target.value)}
          />
        </Section>
      </TabsContent>

      <TabsContent value='memory' className='pt-3'>
        <SteelAiMemoryPage
          workspaceId={workspaceId}
          slug={slug}
          agentId={agent.id}
        />
      </TabsContent>

      <TabsContent value='skills' className='pt-3'>
        <SteelAiSkillsPage
          workspaceId={workspaceId}
          slug={slug}
          agentId={agent.id}
        />
      </TabsContent>

      <TabsContent value='routines' className='pt-3'>
        {routines}
      </TabsContent>
    </Tabs>
  )
}
