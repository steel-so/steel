'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { AgentAvatar } from '@/app/_components/steel-agents/steel-agent-avatar'
import { AgentAvatarLive } from '@/app/_components/steel-agents/steel-agent-avatar-live'
import { SteelAgentRadioChoice } from '@/app/_components/steel-agents/steel-agent-radio-choice'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { isApiErrorCode } from '@/src/hooks/_fetch'
import { useCreateSteelAgent } from '@/src/hooks/use-steel-agents'
import { useSteelAiCapabilities } from '@/src/hooks/use-steel-ai'
import {
  AVATAR_COLORS,
  AVATAR_SHAPES,
  DEFAULT_AGENT_AVATAR_COLOR,
  DEFAULT_AGENT_AVATAR_SHAPE_ID,
} from '@/src/lib/steel-agents/avatar'
import {
  answersFromChatTemplate,
  CHAT_AGENT_TEMPLATES,
} from '@/src/lib/steel-agents/chat-templates'
import {
  buildCustomAgentInput,
  CUSTOM_AGENT_COLORS,
  type CustomAgentAnswers,
  customAgentStepProblems,
  DEFAULT_CUSTOM_AGENT_ANSWERS,
} from '@/src/lib/steel-agents/custom-agent'
import { SteelAiModelSelector } from './steel-ai-model-selector'
import { requestSteelAiAgent } from './steel-ai-open-intent'

/**
 * Creation modal of a CONVERSATION agent, opened from the "+" of the Steel AI
 * side panel (ADR 0079). One screen: live avatar, name, what it should help
 * with, model and a row of ideas (the chat templates). The agent is created
 * in chat mode (no routine: that is an explicit option under the agent's
 * "Faz" or the routine agent page) and its chat opens right after.
 * Who may create is decided by the server; the caller only shows the entry
 * point to people the catalog says can create.
 */
export function SteelAiNewAgentModal({
  open,
  onOpenChange,
  workspaceId,
  slug,
  ownerId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  slug: string
  ownerId: string
}) {
  const router = useRouter()
  const capabilities = useSteelAiCapabilities(workspaceId)
  const create = useCreateSteelAgent(workspaceId)
  const [answers, setAnswers] = useState<CustomAgentAnswers>(
    DEFAULT_CUSTOM_AGENT_ANSWERS,
  )
  const [colorHex, setColorHex] = useState(DEFAULT_AGENT_AVATAR_COLOR)
  const [problems, setProblems] = useState<string[]>([])
  const [limitMessage, setLimitMessage] = useState<string | null>(null)
  const models = capabilities.data?.models ?? []
  const shapeId = answers.shapeId ?? DEFAULT_AGENT_AVATAR_SHAPE_ID
  const shape = AVATAR_SHAPES.find((s) => s.id === shapeId)

  function applyTemplate(template: (typeof CHAT_AGENT_TEMPLATES)[number]) {
    setAnswers((prev) => answersFromChatTemplate(template, prev))
    const hex = CUSTOM_AGENT_COLORS.find((c) => c.key === template.color)?.hex
    if (hex) setColorHex(hex)
  }

  function submit() {
    const found = customAgentStepProblems('IDENTITY', answers)
    setProblems(found)
    setLimitMessage(null)
    if (found.length > 0) return
    const input = buildCustomAgentInput(answers, ownerId)
    create.mutate(
      {
        ...input,
        mode: 'CHAT',
        avatarConfig: shape
          ? { color: colorHex, definition: shape }
          : { color: colorHex },
      },
      {
        onSuccess: (agent) => {
          notify.success('Agente criado.')
          onOpenChange(false)
          setAnswers(DEFAULT_CUSTOM_AGENT_ANSWERS)
          setColorHex(DEFAULT_AGENT_AVATAR_COLOR)
          requestSteelAiAgent(agent.id)
          router.push(`/${slug}/ai?agent=${encodeURIComponent(agent.id)}`)
        },
        onError: (cause) => {
          // The plan cap is not a failure to retry: show the server message.
          if (isApiErrorCode(cause, 'STEEL_AGENT_LIMIT_REACHED')) {
            setLimitMessage(cause.message)
            return
          }
          notify.error(cause, 'Não foi possível criar o agente')
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'max-h-dvh max-w-none overflow-y-auto',
          'max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none',
          'sm:max-h-[90dvh] sm:max-w-2xl',
        )}
      >
        <DialogHeader>
          <DialogTitle>Novo agente</DialogTitle>
          <DialogDescription>
            Um agente de conversa: você fala com ele aqui no Steel AI e ele usa
            as suas permissões.
          </DialogDescription>
        </DialogHeader>

        <div className='mx-auto grid w-full max-w-md gap-4'>
          <div className='flex justify-center'>
            <AgentAvatarLive
              config={shape}
              color={colorHex}
              size={96}
              state='idle'
              label='Prévia do avatar'
            />
          </div>

          <fieldset
            aria-label='Cor do avatar'
            className='flex min-w-0 flex-wrap justify-center gap-2'
          >
            {AVATAR_COLORS.map((option) => (
              <SteelAgentRadioChoice
                key={option.key}
                name='new-agent-color'
                label={option.label}
                checked={colorHex === option.hex}
                onSelect={() => setColorHex(option.hex)}
                style={{ backgroundColor: option.hex }}
                className={cn(
                  'size-6 rounded-full border-2 border-transparent',
                  colorHex === option.hex && 'border-foreground',
                )}
              />
            ))}
          </fieldset>

          <fieldset
            aria-label='Formato do avatar'
            className='flex min-w-0 flex-wrap justify-center gap-1.5'
          >
            {AVATAR_SHAPES.map((option) => (
              <SteelAgentRadioChoice
                key={option.id}
                name='new-agent-shape'
                label={option.name}
                checked={shapeId === option.id}
                onSelect={() =>
                  setAnswers((p) => ({ ...p, shapeId: option.id }))
                }
                className={cn(
                  'rounded-lg border-2 border-transparent p-0.5',
                  shapeId === option.id && 'border-foreground',
                )}
              >
                <AgentAvatar
                  config={option}
                  color={colorHex}
                  size={28}
                  label=''
                />
              </SteelAgentRadioChoice>
            ))}
          </fieldset>

          <div className='grid gap-1.5'>
            <Label htmlFor='new-agent-name'>Nome</Label>
            <Input
              id='new-agent-name'
              value={answers.name}
              maxLength={120}
              placeholder='Como o agente se chama'
              onChange={(e) =>
                setAnswers((p) => ({ ...p, name: e.target.value }))
              }
            />
          </div>
          <div className='grid gap-1.5'>
            <Label htmlFor='new-agent-instructions'>
              Com o que este agente deve ajudar?
            </Label>
            <Textarea
              id='new-agent-instructions'
              rows={4}
              value={answers.instructions}
              maxLength={20_000}
              placeholder='Planejar viagens, comparar opções ou ajudar no trabalho do dia a dia.'
              onChange={(e) =>
                setAnswers((p) => ({ ...p, instructions: e.target.value }))
              }
            />
          </div>
          {models.length > 0 ? (
            <div className='flex items-center justify-between gap-3 rounded-lg border px-3 py-2'>
              <Label>Modelo</Label>
              <SteelAiModelSelector
                models={models}
                defaultKey={capabilities.data?.modelKey ?? null}
                value={answers.modelKey}
                onChange={(key, options) =>
                  setAnswers((p) => ({
                    ...p,
                    modelKey: key,
                    ...(options?.clearEffort ? { reasoningEffort: null } : {}),
                  }))
                }
                effort={answers.reasoningEffort ?? null}
                onEffortChange={(effort) =>
                  setAnswers((p) => ({ ...p, reasoningEffort: effort }))
                }
                className='h-8'
              />
            </div>
          ) : null}
        </div>

        <section aria-label='Ideias' className='grid min-w-0 gap-2'>
          <h3 className='font-medium text-muted-foreground text-xs'>Ideias</h3>
          <ul className='flex min-w-0 gap-2 overflow-x-auto pb-1'>
            {CHAT_AGENT_TEMPLATES.map((template) => (
              <li key={template.id} className='flex'>
                <button
                  type='button'
                  aria-pressed={answers.name === template.name}
                  onClick={() => applyTemplate(template)}
                  className={cn(
                    'w-48 shrink-0 rounded-lg border px-3 py-2 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring',
                    answers.name === template.name && 'border-foreground',
                  )}
                >
                  <span className='block font-medium text-sm'>
                    {template.name}
                  </span>
                  <span className='block text-muted-foreground text-xs'>
                    {template.description}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        {problems.length > 0 ? (
          <ul role='alert' className='text-destructive text-sm'>
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        ) : null}
        {limitMessage ? (
          <p role='alert' className='text-destructive text-sm'>
            {limitMessage}
          </p>
        ) : null}

        <DialogFooter>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={submit} disabled={create.isPending}>
            {create.isPending ? 'Criando...' : 'Criar o agente'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
