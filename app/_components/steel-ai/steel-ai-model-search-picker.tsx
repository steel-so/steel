'use client'

import {
  AiChipIcon,
  ArrowDown01Icon,
  Search01Icon,
  Tick02Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import {
  aiModelSupportsEffort,
  type AiReasoningEffort,
} from '@/src/lib/ai/models'
import type { AiChatModelDTO } from '@/types/steel-ai'
import { SteelAiEffortSelect } from './steel-ai-effort-select'
import { formatModelPrice } from './steel-ai-model-picker'

/** Models whose label, provider or key contains every word of `query`. */
export function filterModels(
  models: AiChatModelDTO[],
  query: string,
): AiChatModelDTO[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return models
  return models.filter((model) => {
    const haystack =
      `${model.label} ${model.providerLabel} ${model.key}`.toLowerCase()
    return words.every((word) => haystack.includes(word))
  })
}

/**
 * Model of an agent: a searchable list ("Pesquisar modelos") with a check on
 * the current one and a "predefinido" tag on the workspace default. Picking
 * the default reports `null` (= keep following the workspace default).
 */
export function SteelAiModelSearchPicker({
  models,
  defaultKey,
  value,
  onChange,
  disabled,
  className,
  effort,
  onEffortChange,
  align = 'end',
}: {
  models: AiChatModelDTO[]
  /** Workspace default model key (capabilities.modelKey). */
  defaultKey: string | null
  /** Model the agent stores; null = the workspace default. */
  value: string | null
  /** `null` = back to the workspace default. */
  onChange: (modelKey: string | null) => void
  disabled?: boolean
  className?: string
  /** Reasoning effort; the footer shows only for models that accept it. */
  effort?: AiReasoningEffort | null
  onEffortChange?: (effort: AiReasoningEffort | null) => void
  align?: 'start' | 'end'
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  if (models.length === 0) return null
  const currentKey = value ?? defaultKey
  const current = models.find((m) => m.key === currentKey) ?? models[0]
  const visible = filterModels(models, query)

  function pick(model: AiChatModelDTO) {
    setOpen(false)
    setQuery('')
    if (model.key === currentKey) return
    onChange(model.key === defaultKey ? null : model.key)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery('')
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
          icon={AiChipIcon}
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
        className='w-80 max-w-[calc(100vw-2rem)] gap-2 p-2'
      >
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
            className='h-8 pl-8 text-sm'
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <ul className='max-h-64 space-y-0.5 overflow-y-auto'>
          {visible.map((model) => (
            <li key={model.key}>
              <button
                type='button'
                aria-pressed={model.key === currentKey}
                onClick={() => pick(model)}
                className='flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none transition-colors hover:bg-muted focus-visible:bg-muted'
              >
                <span className='flex min-w-0 flex-1 flex-col'>
                  <span className='flex items-center gap-1.5'>
                    <span className='truncate'>{model.label}</span>
                    {model.key === defaultKey ? (
                      <span className='shrink-0 rounded-sm bg-muted px-1 text-[10px] text-muted-foreground'>
                        predefinido
                      </span>
                    ) : null}
                  </span>
                  <span className='truncate text-muted-foreground text-xs tabular-nums'>
                    {model.providerLabel} · {formatModelPrice(model)} por 1M
                    tokens
                  </span>
                </span>
                {model.key === currentKey ? (
                  <SteelIcon
                    icon={Tick02Icon}
                    strokeWidth={2}
                    className='size-4 shrink-0'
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
        {onEffortChange && aiModelSupportsEffort(current.key) ? (
          <div className='flex items-center justify-between gap-2 border-t px-1 pt-2'>
            <span className='text-muted-foreground text-xs'>Esforço</span>
            <SteelAiEffortSelect
              value={effort ?? null}
              onChange={onEffortChange}
            />
          </div>
        ) : null}
        <p className='px-1 text-[11px] text-muted-foreground leading-snug'>
          Preço de entrada / saída cobrado da cota do workspace.
        </p>
      </PopoverContent>
    </Popover>
  )
}
