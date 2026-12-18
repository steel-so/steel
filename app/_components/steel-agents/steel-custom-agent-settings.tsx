'use client'

import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import {
  AGENT_MODE_DISABLED_HINT,
  AUTOPILOT_DISABLED_HINT,
  STEEL_AI_MODE_LABEL,
} from '@/app/_components/steel-ai/steel-ai-mode-switch'
import { SteelAiModelSelector } from '@/app/_components/steel-ai/steel-ai-model-selector'
import { SteelAiSkillsPage } from '@/app/_components/steel-ai-skills/steel-ai-skills-page'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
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
import { SteelAgentMemories } from './steel-agent-memories'
import { SteelAgentSkillsDialog } from './steel-agent-skills-dialog'

/** Screens of the panel: the home list and the ones a row opens. */
export type AgentPanelScreen =
  | 'home'
  | 'instructions'
  | 'memories'
  | 'commands'
  | 'routines'

const SCREEN_TITLE: Record<Exclude<AgentPanelScreen, 'home'>, string> = {
  instructions: 'Instruções',
  memories: 'Memórias',
  commands: 'Comandos',
  routines: 'Rotinas',
}

/**
 * `?tab=` of a link (e.g. a notification) to where the panel opens. Legacy
 * tab names keep working; anything unknown opens the home.
 */
export function resolveAgentPanelStart(tab: string | undefined): {
  screen: AgentPanelScreen
  skillsOpen: boolean
} {
  switch (tab) {
    case 'instructions':
      return { screen: 'instructions', skillsOpen: false }
    case 'memory':
    case 'memories':
      return { screen: 'memories', skillsOpen: false }
    case 'routines':
      return { screen: 'routines', skillsOpen: false }
    case 'skills':
      return { screen: 'home', skillsOpen: true }
    default:
      return { screen: 'home', skillsOpen: false }
  }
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

/** Text edited in place: saves on blur (or Enter) when it changed. */
function InlineField({
  label,
  value,
  multiline = false,
  required = false,
  maxLength,
  disabled,
  className,
  onCommit,
}: {
  label: string
  value: string
  multiline?: boolean
  required?: boolean
  maxLength?: number
  disabled: boolean
  className?: string
  onCommit: (next: string) => void
}) {
  const [draft, setDraft] = useState(value)

  function commit() {
    const next = draft.trim()
    if ((required && !next) || next === value.trim()) {
      setDraft(value)
      return
    }
    onCommit(next)
  }

  const shared = {
    'aria-label': label,
    value: draft,
    maxLength,
    disabled,
    onChange: (
      event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => setDraft(event.target.value),
    onBlur: commit,
  }
  const style = cn(
    'border-transparent bg-transparent shadow-none hover:border-input focus-visible:border-ring',
    className,
  )
  return multiline ? (
    <Textarea
      {...shared}
      rows={2}
      placeholder='Descrição'
      className={style}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setDraft(value)
      }}
    />
  ) : (
    <Input
      {...shared}
      className={style}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') setDraft(value)
      }}
    />
  )
}

/** A row of the home that opens a screen (or the Habilidades modal). */
function NavRow({
  label,
  hint,
  onClick,
}: {
  label: string
  hint?: string
  onClick: () => void
}) {
  return (
    <button
      type='button'
      onClick={onClick}
      className='flex w-full min-w-0 items-center gap-2 px-3 py-2.5 text-left text-sm outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50'
    >
      <span className='font-medium'>{label}</span>
      {hint ? (
        <span className='min-w-0 flex-1 truncate text-muted-foreground text-xs'>
          {hint}
        </span>
      ) : (
        <span className='flex-1' />
      )}
      <SteelIcon
        icon={ArrowRight01Icon}
        strokeWidth={2}
        className='size-4 shrink-0 text-muted-foreground'
      />
    </button>
  )
}

/**
 * The agent panel: one column of sections (Visual, Nome, Cérebro, "Sabe",
 * Rotinas) and stacked screens (Instruções, Memórias, Comandos, Rotinas)
 * with a back arrow — no tabs, so nothing wraps or overlaps on a phone.
 * The Steel AI system agent only keeps Visual and Cérebro.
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
  /** The existing routine form plus runs / versions / simulations / config. */
  routines: React.ReactNode
}) {
  const update = useUpdateSteelAgent(workspaceId, agent.id)
  const capabilities = useSteelAiCapabilities(workspaceId)
  const models = capabilities.data?.models ?? []
  const start = resolveAgentPanelStart(initialTab)
  const [screen, setScreen] = useState<AgentPanelScreen>(start.screen)
  const [skillsOpen, setSkillsOpen] = useState(start.skillsOpen)
  const [instructions, setInstructions] = useState(agent.instructions)
  const [modelKey, setModelKey] = useState<string | null>(agent.modelKey)
  const [effort, setEffort] = useState<AiReasoningEffort | null>(
    agent.reasoningEffort,
  )
  const agentModeEnabled = capabilities.data?.agentModeEnabled ?? false
  const autopilotEnabled = capabilities.data?.autopilotEnabled ?? false
  const effectiveModelKey = modelKey ?? capabilities.data?.modelKey ?? null
  const savedAvatar = JSON.stringify(readAgentAvatarConfig(agent.avatarConfig))
  const [avatar, setAvatar] = useState<AgentAvatarConfig>(() =>
    readAgentAvatarConfig(agent.avatarConfig),
  )
  const currentMode = AGENT_CHAT_MODES.find(
    (option) => option.value === agent.chatMode,
  )
  const toolCount = agent.tools?.length ?? 0

  async function save(patch: Partial<SteelAgentInput>) {
    try {
      await update.mutateAsync(patch)
      notify.success('Agente salvo.')
    } catch (error) {
      notify.error(error)
    }
  }

  // The system agent only has the Memórias screen (no instructions, commands, routines).
  if (screen !== 'home' && (!agent.isSystem || screen === 'memories')) {
    return (
      <div className='space-y-4'>
        <div className='flex items-center gap-1'>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label='Voltar'
            onClick={() => setScreen('home')}
          >
            <SteelIcon icon={ArrowLeft01Icon} strokeWidth={2} />
          </Button>
          <h2 className='font-medium text-base'>{SCREEN_TITLE[screen]}</h2>
        </div>
        {screen === 'instructions' ? (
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
              rows={12}
              disabled={!canEdit}
              onChange={(event) => setInstructions(event.target.value)}
            />
          </Section>
        ) : null}
        {screen === 'memories' ? (
          <SteelAgentMemories workspaceId={workspaceId} agentId={agent.id} />
        ) : null}
        {screen === 'commands' ? (
          <SteelAiSkillsPage
            workspaceId={workspaceId}
            slug={slug}
            agentId={agent.id}
            canAdd={canEdit}
          />
        ) : null}
        {screen === 'routines' ? routines : null}
      </div>
    )
  }

  return (
    <div className='space-y-8'>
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

      {agent.isSystem ? null : (
        <section aria-label='Nome e descrição' className='space-y-1'>
          <InlineField
            label='Nome'
            value={agent.name}
            required
            maxLength={80}
            disabled={!canEdit || update.isPending}
            className='h-9 font-medium text-base'
            onCommit={(next) => save({ name: next })}
          />
          <InlineField
            label='Descrição'
            value={agent.description ?? ''}
            multiline
            disabled={!canEdit || update.isPending}
            onCommit={(next) => save({ description: next || null })}
          />
        </section>
      )}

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
          <SteelAiModelSelector
            models={models}
            defaultKey={capabilities.data?.modelKey ?? null}
            value={modelKey}
            onChange={(key, options) => {
              setModelKey(key)
              if (options?.clearEffort) setEffort(null)
            }}
            effort={effort}
            onEffortChange={setEffort}
            readOnly={!canEdit}
            align='start'
            className='h-9 w-fit border px-3'
          />
        ) : (
          <p className='text-muted-foreground text-sm'>
            Nenhum modelo habilitado: o agente usa o padrão do workspace.
          </p>
        )}
        <p className='text-muted-foreground text-xs'>
          {effectiveModelKey && aiModelSupportsEffort(effectiveModelKey)
            ? 'O esforço define quanto o modelo raciocina antes de responder. Sem escolha, vale o padrão do provedor.'
            : 'O modelo escolhido não usa esforço: a opção é ignorada.'}
        </p>
      </Section>

      {agent.isSystem ? (
        <section aria-label='Sabe' className='space-y-2'>
          <h2 className='font-medium text-sm'>Sabe</h2>
          <div className='overflow-hidden rounded-xl border border-border/80 bg-card'>
            <NavRow label='Memórias' onClick={() => setScreen('memories')} />
          </div>
        </section>
      ) : (
        <>
          <section aria-label='Sabe' className='space-y-2'>
            <h2 className='font-medium text-sm'>Sabe</h2>
            <div className='divide-y divide-border/70 overflow-hidden rounded-xl border border-border/80 bg-card'>
              <NavRow
                label='Instruções'
                hint={agent.instructions.split('\n')[0]}
                onClick={() => setScreen('instructions')}
              />
              <div className='space-y-1.5 px-3 py-2.5'>
                <label
                  htmlFor='agent-chat-mode'
                  className='flex flex-wrap items-center gap-2 text-sm'
                >
                  <span className='font-medium'>Modo</span>
                  <select
                    id='agent-chat-mode'
                    aria-label='Modo'
                    value={agent.chatMode ?? ''}
                    disabled={!canEdit || update.isPending}
                    onChange={(event) =>
                      save({
                        chatMode: (event.target.value ||
                          null) as AgentChatMode | null,
                      })
                    }
                    className='h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm disabled:opacity-60'
                  >
                    {AGENT_CHAT_MODES.map((option) => {
                      const locked =
                        (option.value === 'AGENT' && !agentModeEnabled) ||
                        (option.value === 'AUTOPILOT' &&
                          (!agentModeEnabled || !autopilotEnabled))
                      return (
                        <option
                          key={option.value ?? 'default'}
                          value={option.value ?? ''}
                          disabled={locked}
                        >
                          {option.value
                            ? STEEL_AI_MODE_LABEL[option.value]
                            : option.label}
                        </option>
                      )
                    })}
                  </select>
                </label>
                <p className='text-muted-foreground text-xs'>
                  {currentMode?.hint}
                  {!agentModeEnabled
                    ? ` ${AGENT_MODE_DISABLED_HINT}`
                    : !autopilotEnabled
                      ? ` ${AUTOPILOT_DISABLED_HINT}`
                      : ''}
                </p>
              </div>
              <NavRow label='Memórias' onClick={() => setScreen('memories')} />
              <NavRow
                label='Habilidades'
                hint={
                  toolCount === 1 ? '1 habilidade' : `${toolCount} habilidades`
                }
                onClick={() => setSkillsOpen(true)}
              />
              <NavRow label='Comandos' onClick={() => setScreen('commands')} />
            </div>
          </section>

          <section aria-label='Rotinas'>
            <div className='overflow-hidden rounded-xl border border-border/80 bg-card'>
              <NavRow label='Rotinas' onClick={() => setScreen('routines')} />
            </div>
          </section>

          <SteelAgentSkillsDialog
            workspaceId={workspaceId}
            agent={agent}
            canEdit={canEdit}
            open={skillsOpen}
            onOpenChange={setSkillsOpen}
          />
        </>
      )}
    </div>
  )
}
