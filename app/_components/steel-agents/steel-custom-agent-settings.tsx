'use client'

import { useState } from 'react'
import { SteelAiMemoryPage } from '@/app/_components/steel-ai-memory/steel-ai-memory-page'
import { SteelAiEffortSelect } from '@/app/_components/steel-ai/steel-ai-effort-select'
import { SteelAiModelSearchPicker } from '@/app/_components/steel-ai/steel-ai-model-search-picker'
import {
  AGENT_MODE_DISABLED_HINT,
  AUTOPILOT_DISABLED_HINT,
  STEEL_AI_MODE_LABEL,
} from '@/app/_components/steel-ai/steel-ai-mode-switch'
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
  type AiReasoningEffort,
  aiModelSupportsEffort,
} from '@/src/lib/ai/models'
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
  { id: 'does', label: 'Faz' },
  { id: 'memory', label: 'Memória' },
  { id: 'skills', label: 'Habilidades' },
  { id: 'routines', label: 'Rotinas' },
] as const

export type CustomAgentTab = (typeof CUSTOM_AGENT_TABS)[number]['id']

/** Only a known tab opens from the URL; anything else opens the first. */
export function resolveCustomAgentTab(tab: string | undefined): CustomAgentTab {
  return CUSTOM_AGENT_TABS.find((known) => known.id === tab)?.id ?? 'visual'
}

type AgentChatMode = 'EXPLORE' | 'AGENT' | 'AUTOPILOT'

const AGENT_CHAT_MODES: {
  value: AgentChatMode | null
  label?: string
  hint: string
}[] = [
  {
    value: null,
    label: 'Padrão da conversa',
    hint: 'Sem modo próprio: cada conversa usa o modo em que foi iniciada (Ask, se nenhum).',
  },
  {
    value: 'EXPLORE',
    hint: 'Só responde e consulta dados — não altera nada.',
  },
  {
    value: 'AGENT',
    hint: 'Propõe criar, alterar ou excluir registros. Nada é feito sem a confirmação de quem conversa.',
  },
  {
    value: 'AUTOPILOT',
    hint: 'Executa as alterações sozinho. Ferramentas que sempre pedem confirmação (como importar ou disparar campanhas) continuam pedindo.',
  },
]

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
  const [effort, setEffort] = useState<AiReasoningEffort | null>(
    agent.reasoningEffort,
  )
  const [chatMode, setChatMode] = useState<AgentChatMode | null>(
    agent.chatMode,
  )
  const agentModeEnabled = capabilities.data?.agentModeEnabled ?? false
  const autopilotEnabled = capabilities.data?.autopilotEnabled ?? false
  const effectiveModelKey = modelKey ?? capabilities.data?.modelKey ?? null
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
          dirty={
            canEdit &&
            (modelKey !== agent.modelKey || effort !== agent.reasoningEffort)
          }
          onSave={() => save({ modelKey, reasoningEffort: effort })}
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
          <div className='grid gap-2'>
            <Label>Esforço</Label>
            <SteelAiEffortSelect
              value={effort}
              onChange={setEffort}
              disabled={!canEdit}
            />
            <p className='text-muted-foreground text-xs'>
              {effectiveModelKey && aiModelSupportsEffort(effectiveModelKey)
                ? 'Quanto o modelo raciocina antes de responder. Sem escolha, vale o padrão do provedor.'
                : 'O modelo escolhido não usa esforço: a opção é ignorada.'}
            </p>
          </div>
        </Section>
      </TabsContent>

      <TabsContent value='does' className='pt-3'>
        <Section
          title='Faz'
          hint='O modo padrão do chat com este agente. O chat só mostra o modo; o atalho Teste simula sem alterar nada.'
          pending={update.isPending}
          dirty={canEdit && chatMode !== agent.chatMode}
          onSave={() => save({ chatMode })}
        >
          <fieldset
            aria-label='Modo do agente'
            className='m-0 grid gap-2 border-0 p-0'
          >
            {AGENT_CHAT_MODES.map((option) => {
              const locked =
                (option.value === 'AGENT' && !agentModeEnabled) ||
                (option.value === 'AUTOPILOT' &&
                  (!agentModeEnabled || !autopilotEnabled))
              return (
                <label
                  key={option.value ?? 'default'}
                  className='flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm has-[:checked]:border-primary has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60'
                >
                  <input
                    type='radio'
                    name='agent-chat-mode'
                    className='mt-1'
                    checked={chatMode === option.value}
                    disabled={!canEdit || locked}
                    onChange={() => setChatMode(option.value)}
                  />
                  <span className='grid gap-0.5'>
                    <span className='font-medium'>
                      {option.value
                        ? STEEL_AI_MODE_LABEL[option.value]
                        : option.label}
                    </span>
                    <span className='text-muted-foreground text-xs'>
                      {locked
                        ? option.value === 'AUTOPILOT' && agentModeEnabled
                          ? AUTOPILOT_DISABLED_HINT
                          : AGENT_MODE_DISABLED_HINT
                        : option.hint}
                    </span>
                  </span>
                </label>
              )
            })}
          </fieldset>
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
