'use client'

import { CornerDownRightIcon } from '@hugeicons-pro/core-stroke-rounded'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { SteelAgentAvatarView } from '@/app/_components/steel-agents/steel-agent-avatar-view'
import { AiInsightHighlights } from '@/app/_components/steel-ai-insights/ai-insight-highlights'
import { SteelIcon } from '@/components/icon/icon'
import { Skeleton } from '@/components/ui/skeleton'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { useEnabledAiSkills } from '@/src/hooks/use-ai-skills'
import { useSteelAgent } from '@/src/hooks/use-steel-agents'
import {
  useCreateSteelAiConversation,
  useSteelAiCapabilities,
} from '@/src/hooks/use-steel-ai'
import { AI_SKILL_SLUG_PATTERN } from '@/src/lib/ai/context/skill-command'
import { isQuotaExceeded } from '@/src/lib/ai/quota'
import type { AiConversationModeDTO } from '@/types/steel-ai'
import {
  STEEL_AI_DEFAULT_ATTACHMENT_LIMITS,
  useSteelAiDraftAttachments,
} from './steel-ai-attachments'
import { SteelAiComposer } from './steel-ai-composer'
import { useSteelAiWorkspace } from './steel-ai-context'
import { stashSteelAiPrompt } from './steel-ai-handoff'
import { allowedSteelAiMode } from './steel-ai-mode-switch'
import {
  STEEL_AI_DISABLED_MESSAGE,
  STEEL_AI_QUOTA_MESSAGE,
  SteelAiNotice,
} from './steel-ai-notice'
import { STEEL_AI_MODULE_META, steelAiStartersFor } from './steel-ai-starters'
import { SteelAiTopBar } from './steel-ai-top-bar'

/** `?skill=my-work` → "my-work" (only a valid command). */
export function skillFromSearch(search: string): string | null {
  const slug = new URLSearchParams(search).get('skill')?.toLowerCase() ?? ''
  return AI_SKILL_SLUG_PATTERN.test(slug) ? slug : null
}

/** `?agent=<id>` → the custom agent the new chat is with (null = Steel IA). */
export function agentFromSearch(search: string): string | null {
  const id = new URLSearchParams(search).get('agent')?.trim() ?? ''
  return id && id.length <= 64 ? id : null
}

/** Longest prefilled prompt accepted from the URL. */
const MAX_PROMPT_FROM_URL = 2000

/**
 * `?prompt=…` → the text to prefill (the "Perguntar ao Steel AI" button of
 * the proactive AI insights, ADR 0040). Only fills the composer: the user
 * reviews and sends it.
 */
export function promptFromSearch(search: string): string | null {
  const prompt = new URLSearchParams(search).get('prompt')?.trim() ?? ''
  return prompt ? prompt.slice(0, MAX_PROMPT_FROM_URL) : null
}

/** Starters shown on phones — the rest appear from `sm` up. */
const MOBILE_STARTERS = 4

/**
 * New chat: greeting, centered composer and prompt starters. Submitting
 * creates the conversation, hands the prompt to the chat screen and
 * navigates there — the chat screen docks the composer and streams.
 */
export function SteelAiWelcome({ search }: { search?: string } = {}) {
  const { workspaceId, slug, firstName } = useSteelAiWorkspace()
  const router = useRouter()
  const capabilities = useSteelAiCapabilities(workspaceId)
  const skills = useEnabledAiSkills(workspaceId)
  const createConversation = useCreateSteelAiConversation(workspaceId)
  const [draft, setDraft] = useState('')
  const [mode, setMode] = useState<AiConversationModeDTO | null>(null)
  const [modelKey, setModelKey] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // With `search` (from the server page) the agent is derived on every render,
  // never stored: nothing can lag behind the URL when clicks come fast.
  const [legacyAgentId, setLegacyAgentId] = useState<string | null>(null)
  const agentId =
    search === undefined ? legacyAgentId : agentFromSearch(search)
  const agent = useSteelAgent(workspaceId, agentId ?? '')
  const caps = capabilities.data
  // "Usar no chat" on the Skills page links here with ?skill=<slug>.
  // `search` comes from the page (server `searchParams`), so a client-side
  // switch between `?agent=` values is seen without a reload; without it the
  // address bar is read once, as before.
  useEffect(() => {
    const current = search ?? window.location.search
    const slug = skillFromSearch(current)
    if (slug) setDraft(`/${slug} `)
    const prompt = promptFromSearch(current)
    if (prompt) setDraft(prompt)
    if (search === undefined) setLegacyAgentId(agentFromSearch(current))
  }, [search])
  // No conversation yet: files wait until it is created on submit.
  const files = useSteelAiDraftAttachments({
    workspaceId,
    conversationId: null,
    limits: caps?.attachments ?? STEEL_AI_DEFAULT_ATTACHMENT_LIMITS,
    onReject: (message) => notify.error(message),
  })

  const agentModeEnabled = caps?.agentModeEnabled ?? false
  const autopilotEnabled = caps?.autopilotEnabled ?? false
  const aiDisabled = caps?.aiEnabled === false
  // With an agent, its configured mode is the starting point.
  // Until the agent loads the indicator shows, so a custom agent never flashes
  // the selector it does not have.
  const customAgent = Boolean(agentId && !agent.data?.isSystem)
  const chosenMode =
    mode ?? (customAgent ? agent.data?.chatMode : null) ?? 'EXPLORE'
  const effectiveMode = caps ? allowedSteelAiMode(chosenMode, caps) : 'EXPLORE'
  const selectedModel = modelKey ?? caps?.modelKey ?? null
  const quota = caps?.quota
  const quotaExhausted = quota
    ? isQuotaExceeded(quota.usedUsd, quota.quotaUsd)
    : false
  // A chat with a custom agent: its own model and instructions apply, so the
  // default starters, insights, model and skills pickers stay out.
  const starters =
    capabilities.data && !agentId
      ? steelAiStartersFor(capabilities.data.modules, agentModeEnabled)
      : []

  async function start(
    content: string,
    startMode: AiConversationModeDTO,
    withFiles = false,
  ) {
    const text = content.trim()
    const hasFiles = withFiles && files.items.length > 0
    if ((!text && !hasFiles) || createConversation.isPending || leaving) return
    setError(null)
    setLeaving(true)
    try {
      const conversation = await createConversation.mutateAsync({
        mode: startMode,
        ...(agentId
          ? { agentId }
          : selectedModel && { modelKey: selectedModel }),
      })
      const attachments = hasFiles ? await files.uploadAll(conversation.id) : []
      if (!attachments) {
        setLeaving(false)
        setError(
          'Não foi possível enviar um dos anexos. Remova-o ou tente de novo.',
        )
        return
      }
      stashSteelAiPrompt(conversation.id, {
        content: text,
        mode: startMode,
        modelKey: agentId ? null : selectedModel,
        attachments,
      })
      router.push(`/${slug}/ai/${conversation.id}`)
    } catch (err) {
      setLeaving(false)
      setError(
        err instanceof Error ? err.message : 'Não foi possível iniciar o chat.',
      )
    }
  }

  return (
    <div className='flex h-full w-full min-w-0 flex-col motion-safe:fade-in-0 motion-safe:animate-in motion-safe:duration-200'>
      <SteelAiTopBar />
      <div className='flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-3 py-6 sm:px-6 sm:py-8'>
        <div className='my-auto flex w-full max-w-2xl flex-col items-center gap-6 sm:gap-8'>
          <div
            className={cn(
              'flex flex-col items-center gap-3 text-center motion-safe:transition-all motion-safe:duration-300',
              leaving && '-translate-y-2 opacity-0',
            )}
          >
            {agentId && agent.data ? (
              <SteelAgentAvatarView
                agentId={agentId}
                avatarConfig={agent.data.avatarConfig}
                size={56}
                live
              />
            ) : null}
            <div className='space-y-1.5'>
              <h1 className='font-medium text-2xl tracking-tight sm:text-3xl'>
                {agentId
                  ? (agent.data?.name ?? 'Agente')
                  : firstName
                    ? `Olá, ${firstName}`
                    : 'Olá'}
              </h1>
              <p className='text-muted-foreground text-sm'>
                {agentId
                  ? (agent.data?.description ?? 'Converse com este agente.')
                  : 'Como posso ajudar você hoje?'}
              </p>
            </div>
          </div>

          {aiDisabled ? (
            <SteelAiNotice className='w-full'>
              {STEEL_AI_DISABLED_MESSAGE}
            </SteelAiNotice>
          ) : quotaExhausted ? (
            <SteelAiNotice className='w-full'>
              {STEEL_AI_QUOTA_MESSAGE}
            </SteelAiNotice>
          ) : null}
          {agentId && agent.isError ? (
            <SteelAiNotice className='w-full'>
              Não foi possível abrir este agente. Ele pode ter sido removido ou
              pausado.
            </SteelAiNotice>
          ) : null}
          {error ? (
            <SteelAiNotice className='w-full'>{error}</SteelAiNotice>
          ) : null}

          <SteelAiComposer
            agentName={agentId ? agent.data?.name : undefined}
            value={draft}
            onChange={setDraft}
            onSubmit={() => start(draft, effectiveMode, true)}
            mode={effectiveMode}
            onModeChange={setMode}
            agentModeEnabled={agentModeEnabled}
            autopilotEnabled={autopilotEnabled}
            attachments={{
              items: files.items,
              onAdd: files.add,
              onRemove: files.discard,
              accept: (caps?.attachments ?? STEEL_AI_DEFAULT_ATTACHMENT_LIMITS)
                .accept,
            }}
            model={
              caps && !agentId
                ? {
                    models: caps.models,
                    value: selectedModel,
                    onChange: setModelKey,
                  }
                : undefined
            }
            agentChat={
              customAgent
                ? {
                    testing: effectiveMode === 'TEST',
                    onToggleTest: () =>
                      setMode(effectiveMode === 'TEST' ? null : 'TEST'),
                  }
                : undefined
            }
            skills={agentId ? undefined : skills}
            isSubmitting={leaving}
            disabled={
              quotaExhausted || aiDisabled || Boolean(agentId && agent.isError)
            }
            autoFocus
          />

          <div
            className={cn(
              'w-full motion-safe:transition-opacity motion-safe:duration-300',
              leaving && 'opacity-0',
            )}
          >
            {capabilities.isLoading && !agentId ? (
              <div className='space-y-1' aria-hidden>
                {[0, 1, 2, 3].map((key) => (
                  <Skeleton key={key} className='h-10 rounded-lg' />
                ))}
              </div>
            ) : starters.length > 0 ? (
              <div className='space-y-1'>
                <p className='px-3 font-medium text-muted-foreground text-xs'>
                  Sugestões
                </p>
                <ul className='divide-y divide-border/60'>
                  {starters.map((starter, index) => {
                    const meta = STEEL_AI_MODULE_META[starter.module]
                    return (
                      <li
                        key={starter.prompt}
                        className={cn(
                          'min-w-0',
                          index >= MOBILE_STARTERS && 'hidden sm:block',
                        )}
                      >
                        <button
                          type='button'
                          disabled={quotaExhausted || aiDisabled || leaving}
                          onClick={() => start(starter.prompt, starter.mode)}
                          className='group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50'
                        >
                          <SteelIcon
                            icon={CornerDownRightIcon}
                            strokeWidth={2}
                            className='size-4 shrink-0 text-muted-foreground'
                          />
                          <span className='min-w-0 flex-1 truncate text-sm'>
                            {starter.label}
                          </span>
                          <span className='hidden shrink-0 text-muted-foreground text-xs sm:block'>
                            {meta.label}
                            {starter.mode === 'AGENT' ? ' · Build' : ''}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ) : null}
          </div>

          {aiDisabled || agentId ? null : (
            <div
              className={cn(
                'w-full motion-safe:transition-opacity motion-safe:duration-300',
                leaving && 'opacity-0',
              )}
            >
              <AiInsightHighlights workspaceId={workspaceId} slug={slug} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
