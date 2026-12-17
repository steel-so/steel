'use client'

import { cn } from '@/lib/utils'
import {
  AI_REASONING_EFFORT_LABELS,
  AI_REASONING_EFFORTS,
  type AiReasoningEffort,
} from '@/src/lib/ai/models'

/**
 * Reasoning effort (Baixo / Médio / Alto). Clicking the selected one goes
 * back to "predefinido" (null = the provider default).
 */
export function SteelAiEffortSelect({
  value,
  onChange,
  disabled,
  className,
}: {
  value: AiReasoningEffort | null
  onChange: (effort: AiReasoningEffort | null) => void
  disabled?: boolean
  className?: string
}) {
  return (
    <fieldset
      aria-label='Esforço'
      className={cn(
        'm-0 inline-flex h-7 items-center gap-0.5 rounded-md border-0 bg-muted p-0.5',
        className,
      )}
    >
      {AI_REASONING_EFFORTS.map((effort) => {
        const checked = value === effort
        return (
          <button
            key={effort}
            type='button'
            aria-pressed={checked}
            disabled={disabled}
            onClick={() => onChange(checked ? null : effort)}
            className={cn(
              'inline-flex h-6 items-center rounded-[5px] px-2 font-medium text-muted-foreground text-xs transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-50',
              checked && 'bg-background text-foreground shadow-xs',
            )}
          >
            {AI_REASONING_EFFORT_LABELS[effort]}
          </button>
        )
      })}
    </fieldset>
  )
}
