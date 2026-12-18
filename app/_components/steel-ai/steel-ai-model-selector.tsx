'use client'

import {
  AiBrain01Icon,
  AiChipIcon,
  AiMagicIcon,
  ArrowDown01Icon,
  Search01Icon,
  Tick02Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useId, useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import {
  AI_REASONING_EFFORT_LABELS,
  aiModelEffortLevels,
  type AiReasoningEffort,
  isAiReasoningEffort,
} from '@/src/lib/ai/models'
import type { AiChatModelDTO } from '@/types/steel-ai'

const PROVIDER_ICONS = {
  openai: AiChipIcon,
  anthropic: AiBrain01Icon,
} as const

type ModelProvider = AiChatModelDTO['provider']

/** Providers that have at least one model, in the order the server lists them. */
export function modelProviders(
  models: AiChatModelDTO[],
): { provider: ModelProvider; label: string }[] {
  const providers: { provider: ModelProvider; label: string }[] = []
  for (const model of models) {
    if (!providers.some((p) => p.provider === model.provider)) {
      providers.push({ provider: model.provider, label: model.providerLabel })
    }
  }
  return providers
}

/** Models of `provider` whose label or key contains every word of `query`. */
export function filterModels(
  models: AiChatModelDTO[],
  provider: ModelProvider,
  query: string,
): AiChatModelDTO[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return models.filter((model) => {
    if (model.provider !== provider) return false
    const haystack = `${model.label} ${model.key}`.toLowerCase()
    return words.every((word) => haystack.includes(word))
  })
}

/**
 * The one model selector of Steel AI (agent wizard, "Cérebro" and the chat top
 * bar). A popover with the configured providers on the left, the searchable
 * models of the active provider (names only), a check on the current one, a
 * "predefinido" tag on the workspace default and, in the footer, the "Esforço"
 * the current model supports (hidden when it supports none). Picking the
 * default reports `null` (= keep following the workspace default). Without
 * permission (`readOnly`) it is plain text and cannot be opened.
 */
export function SteelAiModelSelector({
  models,
  defaultKey,
  value,
  onChange,
  effort,
  onEffortChange,
  disabled,
  readOnly,
  className,
  align = 'end',
}: {
  models: AiChatModelDTO[]
  /** Workspace default model key (capabilities.modelKey). */
  defaultKey: string | null
  /** Model the agent stores; null = the workspace default. */
  value: string | null
  /**
   * `null` = back to the workspace default. `clearEffort` is set when the new
   * model takes no effort but one is stored: the caller drops it in the same
   * update, so a single save carries both fields.
   */
  onChange: (modelKey: string | null, options?: { clearEffort: true }) => void
  /** Reasoning effort; null = the provider default. */
  effort?: AiReasoningEffort | null
  /** Omit to hide the effort footer (callers that do not store it). */
  onEffortChange?: (effort: AiReasoningEffort | null) => void
  /** Temporarily inert (e.g. saving). */
  disabled?: boolean
  /** No permission to change the model: read-only text instead of a button. */
  readOnly?: boolean
  className?: string
  align?: 'start' | 'end'
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [pickedProvider, setPickedProvider] = useState<string | null>(null)
  const effortId = useId()
  if (models.length === 0) return null
  const currentKey = value ?? defaultKey
  const current = models.find((m) => m.key === currentKey) ?? models[0]
  const providers = modelProviders(models)
  const activeProvider =
    providers.find((p) => p.provider === pickedProvider) ??
    providers.find((p) => p.provider === current.provider) ??
    providers[0]
  const visible = filterModels(models, activeProvider.provider, query)
  const effortLevels = aiModelEffortLevels(current.key)

  if (readOnly) {
    return (
      <span
        className={cn(
          'inline-flex h-7 min-w-0 items-center gap-1 px-1.5 font-medium text-muted-foreground text-xs',
          className,
        )}
      >
        <SteelIcon
          icon={PROVIDER_ICONS[current.provider] ?? AiMagicIcon}
          strokeWidth={2}
          className='size-3.5 shrink-0'
        />
        <span className='truncate'>{current.label}</span>
      </span>
    )
  }

  function pick(model: AiChatModelDTO) {
    setOpen(false)
    if (model.key === currentKey) return
    const nextKey = model.key === defaultKey ? null : model.key
    // A stale effort must not follow the agent to a model that takes none.
    const takesEffort = aiModelEffortLevels(model.key).length > 0
    if (effort && onEffortChange && !takesEffort) {
      onChange(nextKey, { clearEffort: true })
      return
    }
    onChange(nextKey)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) {
          setQuery('')
          setPickedProvider(null)
        }
      }}
    >
      <PopoverTrigger
        disabled={disabled}
        aria-label={`Modelo: ${current.label}`}
        className={cn(
          'inline-flex h-7 min-w-0 items-center gap-1 rounded-md px-1.5 font-medium text-muted-foreground text-xs outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-popup-open:bg-muted data-popup-open:text-foreground',
          className,
        )}
      >
        <SteelIcon
          icon={PROVIDER_ICONS[current.provider] ?? AiMagicIcon}
          strokeWidth={2}
          className='size-3.5 shrink-0'
        />
        <span className='truncate'>{current.label}</span>
        <SteelIcon
          icon={ArrowDown01Icon}
          strokeWidth={2}
          className='size-3 shrink-0'
        />
      </PopoverTrigger>
      <PopoverContent
        align={align}
        className='w-[min(24rem,calc(100vw-1.5rem))] gap-0 overflow-hidden p-0'
      >
        <div className='flex min-h-0'>
          {providers.length > 1 ? (
            <ul
              aria-label='Provedores'
              className='m-0 flex shrink-0 list-none flex-col gap-1 border-r bg-muted/40 p-1.5'
            >
              {providers.map((provider) => (
                <li key={provider.provider}>
                  <button
                    type='button'
                    aria-label={provider.label}
                    title={provider.label}
                    aria-pressed={provider.provider === activeProvider.provider}
                    onClick={() => setPickedProvider(provider.provider)}
                    className={cn(
                      'inline-flex size-9 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50',
                      provider.provider === activeProvider.provider &&
                        'bg-background text-foreground shadow-xs',
                    )}
                  >
                    <SteelIcon
                      icon={PROVIDER_ICONS[provider.provider] ?? AiMagicIcon}
                      strokeWidth={2}
                      className='size-4'
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className='flex min-w-0 flex-1 flex-col gap-2 p-2'>
            <p className='truncate px-1 font-medium text-sm'>
              {activeProvider.label}
            </p>
            <div className='relative'>
              <SteelIcon
                icon={Search01Icon}
                strokeWidth={2}
                className='-translate-y-1/2 pointer-events-none absolute top-1/2 left-2.5 size-3.5 text-muted-foreground'
              />
              <Input
                autoFocus
                value={query}
                placeholder='Pesquisar modelos'
                aria-label='Pesquisar modelos'
                className='h-9 pl-8 text-sm'
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <ul
              aria-label='Modelos'
              className='m-0 max-h-[min(16rem,45dvh)] list-none space-y-0.5 overflow-y-auto p-0'
            >
              {visible.map((model) => (
                <li key={model.key}>
                  <button
                    type='button'
                    aria-pressed={model.key === currentKey}
                    onClick={() => pick(model)}
                    className='flex min-h-9 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none transition-colors hover:bg-muted focus-visible:bg-muted'
                  >
                    <span className='truncate'>{model.label}</span>
                    {model.key === defaultKey ? (
                      <span className='shrink-0 rounded-sm bg-muted px-1 text-[10px] text-muted-foreground'>
                        predefinido
                      </span>
                    ) : null}
                    {model.key === currentKey ? (
                      <SteelIcon
                        icon={Tick02Icon}
                        strokeWidth={2}
                        className='ml-auto size-4 shrink-0'
                      />
                    ) : null}
                  </button>
                </li>
              ))}
              {visible.length === 0 ? (
                <li className='px-2 py-3 text-center text-muted-foreground text-xs'>
                  Nenhum modelo encontrado.
                </li>
              ) : null}
            </ul>
          </div>
        </div>
        {onEffortChange && effortLevels.length > 0 ? (
          <div className='flex items-center justify-between gap-2 border-t px-3 py-2'>
            <label
              htmlFor={effortId}
              className='text-muted-foreground text-xs'
            >
              Esforço
            </label>
            <span className='relative inline-flex items-center'>
              <select
                id={effortId}
                value={effort ?? ''}
                onChange={(event) =>
                  onEffortChange(
                    isAiReasoningEffort(event.target.value)
                      ? event.target.value
                      : null,
                  )
                }
                className='h-9 appearance-none rounded-md border bg-background pr-7 pl-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50'
              >
                <option value=''>Padrão</option>
                {effortLevels.map((level) => (
                  <option key={level} value={level}>
                    {AI_REASONING_EFFORT_LABELS[level]}
                  </option>
                ))}
              </select>
              <SteelIcon
                icon={ArrowDown01Icon}
                strokeWidth={2}
                className='pointer-events-none absolute right-2 size-3 text-muted-foreground'
              />
            </span>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
