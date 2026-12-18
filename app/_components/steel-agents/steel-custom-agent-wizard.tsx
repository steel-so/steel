'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { SteelAiModelSelector } from '@/app/_components/steel-ai/steel-ai-model-selector'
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
import { useSteelAiCapabilities } from '@/src/hooks/use-steel-ai'
import { useCreateSteelAgent } from '@/src/hooks/use-steel-agents'
import {
  answersFromChatTemplate,
  CHAT_AGENT_TEMPLATES,
} from '@/src/lib/steel-agents/chat-templates'
import { agentConfigHref } from '@/src/lib/steel-agents/config-link'
import {
  buildCustomAgentInput,
  CUSTOM_AGENT_COLORS,
  type CustomAgentAnswers,
  type CustomAgentStep,
  customAgentStepProblems,
  DEFAULT_CUSTOM_AGENT_ANSWERS,
} from '@/src/lib/steel-agents/custom-agent'
import { SteelAgentRadioChoice } from './steel-agent-radio-choice'

const STEPS: { id: CustomAgentStep; label: string }[] = [
  { id: 'IDENTITY', label: 'Identidade' },
  { id: 'MODEL', label: 'Modelo' },
  { id: 'AVATAR', label: 'Avatar' },
  { id: 'REVIEW', label: 'Revisão' },
]

/**
 * Wizard of a custom agent that chats: name and description, model, avatar
 * and a review. Who may create is decided by the workspace governance
 * (the server refuses with a clear message); the caller only shows the entry
 * point to people the catalog says can create.
 */
export function SteelCustomAgentWizard({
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
  const [step, setStep] = useState<CustomAgentStep>('IDENTITY')
  const [answers, setAnswers] = useState<CustomAgentAnswers>(
    DEFAULT_CUSTOM_AGENT_ANSWERS,
  )
  const [problems, setProblems] = useState<string[]>([])
  const index = STEPS.findIndex((s) => s.id === step)
  const models = capabilities.data?.models ?? []
  const modelKey = answers.modelKey ?? capabilities.data?.modelKey ?? null
  const model = models.find((m) => m.key === modelKey)
  const set = <K extends keyof CustomAgentAnswers>(
    key: K,
    value: CustomAgentAnswers[K],
  ) => setAnswers((prev) => ({ ...prev, [key]: value }))

  function next() {
    const found = customAgentStepProblems(step, answers)
    setProblems(found)
    if (found.length === 0) setStep(STEPS[index + 1]?.id ?? step)
  }

  function submit() {
    create.mutate(buildCustomAgentInput(answers, ownerId), {
      onSuccess: (agent) => {
        notify.success('Agente criado.')
        onOpenChange(false)
        router.push(agentConfigHref(slug, agent.id))
      },
      onError: (cause) =>
        notify.error(cause, 'Não foi possível criar o agente'),
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-xl'>
        <DialogHeader>
          <DialogTitle>Novo agente de conversa</DialogTitle>
          <DialogDescription>
            Passo {index + 1} de {STEPS.length}: {STEPS[index]?.label}. Você
            conversa com ele no Steel IA; ele usa as suas permissões.
          </DialogDescription>
        </DialogHeader>

        {step === 'IDENTITY' ? (
          <div className='grid gap-4'>
            <div className='grid gap-1.5'>
              <Label id='custom-agent-templates-label'>
                Começar de um modelo
              </Label>
              <fieldset
                aria-labelledby='custom-agent-templates-label'
                className='grid min-w-0 gap-2 sm:grid-cols-2'
              >
                {CHAT_AGENT_TEMPLATES.map((template) => (
                  <button
                    key={template.id}
                    type='button'
                    aria-pressed={answers.name === template.name}
                    onClick={() =>
                      setAnswers((prev) =>
                        answersFromChatTemplate(template, prev),
                      )
                    }
                    className={cn(
                      'rounded-lg border px-3 py-2 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring',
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
                ))}
              </fieldset>
            </div>
            <div className='grid gap-1.5'>
              <Label htmlFor='custom-agent-name'>Nome</Label>
              <Input
                id='custom-agent-name'
                value={answers.name}
                maxLength={120}
                onChange={(e) => set('name', e.target.value)}
              />
            </div>
            <div className='grid gap-1.5'>
              <Label htmlFor='custom-agent-description'>Descrição</Label>
              <Input
                id='custom-agent-description'
                value={answers.description}
                maxLength={2000}
                placeholder='Para que serve este agente'
                onChange={(e) => set('description', e.target.value)}
              />
            </div>
            <div className='grid gap-1.5'>
              <Label htmlFor='custom-agent-instructions'>Instruções</Label>
              <Textarea
                id='custom-agent-instructions'
                rows={5}
                value={answers.instructions}
                maxLength={20_000}
                placeholder='Como o agente deve se comportar e responder'
                onChange={(e) => set('instructions', e.target.value)}
              />
            </div>
          </div>
        ) : null}

        {step === 'MODEL' ? (
          <div className='grid gap-2'>
            <Label>Modelo de IA</Label>
            {models.length > 0 ? (
              <SteelAiModelSelector
                models={models}
                defaultKey={capabilities.data?.modelKey ?? null}
                value={answers.modelKey}
                onChange={(key, options) =>
                  setAnswers((prev) => ({
                    ...prev,
                    modelKey: key,
                    ...(options?.clearEffort ? { reasoningEffort: null } : {}),
                  }))
                }
                effort={answers.reasoningEffort ?? null}
                onEffortChange={(effort) => set('reasoningEffort', effort)}
                align='start'
                className='h-9 w-fit border px-3'
              />
            ) : (
              <p className='text-muted-foreground text-sm'>
                Nenhum modelo habilitado: o agente usará o padrão do workspace.
              </p>
            )}
            <p className='text-muted-foreground text-xs'>
              Só aparecem os provedores e modelos habilitados no workspace.
            </p>
          </div>
        ) : null}

        {step === 'AVATAR' ? (
          <div className='grid gap-2'>
            <Label>Cor do avatar</Label>
            <fieldset
              aria-label='Cor do avatar'
              className='flex min-w-0 flex-wrap gap-2'
            >
              {CUSTOM_AGENT_COLORS.map((color) => (
                <SteelAgentRadioChoice
                  key={color.key}
                  name='custom-agent-color'
                  label={color.label}
                  checked={answers.color === color.key}
                  onSelect={() => set('color', color.key)}
                  style={{ backgroundColor: color.hex }}
                  className={cn(
                    'size-9 rounded-full border-2 border-transparent',
                    answers.color === color.key && 'border-foreground',
                  )}
                />
              ))}
            </fieldset>
          </div>
        ) : null}

        {step === 'REVIEW' ? (
          <div className='space-y-2 text-sm'>
            <p>
              <span className='font-medium'>{answers.name.trim()}</span>
              {answers.description.trim()
                ? ` — ${answers.description.trim()}`
                : null}
            </p>
            <p className='text-muted-foreground'>
              Modelo: {model?.label ?? 'padrão do workspace'}.
            </p>
            <p className='text-muted-foreground'>
              {(answers.tools?.length ?? 0) > 0
                ? 'O agente conversa e não tem rotina: a rotina semanal só é criada se você pedir no chat. Importar contatos e disparar campanhas sempre pedem a sua confirmação.'
                : 'O agente só conversa: não tem rotinas. Ações que gravam dados continuam pedindo a sua confirmação.'}
            </p>
          </div>
        ) : null}

        {problems.length > 0 ? (
          <ul role='alert' className='text-destructive text-sm'>
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        ) : null}

        <DialogFooter>
          {index > 0 ? (
            <Button
              variant='outline'
              onClick={() => setStep(STEPS[index - 1]?.id ?? step)}
            >
              Voltar
            </Button>
          ) : null}
          {step === 'REVIEW' ? (
            <Button onClick={submit} disabled={create.isPending}>
              {create.isPending ? 'Criando...' : 'Criar agente'}
            </Button>
          ) : (
            <Button onClick={next}>Continuar</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
