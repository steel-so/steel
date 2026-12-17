'use client'

import { CornerDownRightIcon } from '@hugeicons-pro/core-stroke-rounded'
import { SteelIcon } from '@/components/icon/icon'
import type { AiConversationModeDTO, AiModuleDTO } from '@/types/steel-ai'
import { allowedSteelAiMode } from './steel-ai-mode-switch'
import { STEEL_AI_MODULE_META, steelAiStartersFor } from './steel-ai-starters'

/**
 * Suggestions of an empty conversation, for any agent (ADR 0079: the
 * conversation is the entry point, there is no separate welcome screen).
 * Picking one sends it as the first message.
 */
export function SteelAiChatStarters({
  modules,
  agentModeEnabled,
  disabled,
  agentMode = null,
  switches = null,
  onPick,
}: {
  modules: AiModuleDTO[]
  agentModeEnabled: boolean
  disabled?: boolean
  /** Fixed chat mode of the agent (null = the starter's own mode). */
  agentMode?: AiConversationModeDTO | null
  /** Workspace switches: a mode that was switched off falls back. */
  switches?: { agentModeEnabled: boolean; autopilotEnabled: boolean } | null
  onPick: (prompt: string, mode: AiConversationModeDTO) => void
}) {
  const fixedMode = agentMode ? allowedSteelAiMode(agentMode, switches) : null
  const starters = steelAiStartersFor(modules, agentModeEnabled).map(
    (starter) => ({ ...starter, mode: fixedMode ?? starter.mode }),
  )
  if (starters.length === 0) return null
  return (
    <div className='space-y-1 pt-10'>
      <p className='px-3 font-medium text-muted-foreground text-xs'>
        Sugestões
      </p>
      <ul className='divide-y divide-border/60'>
        {starters.map((starter) => (
          <li key={starter.prompt} className='min-w-0'>
            <button
              type='button'
              disabled={disabled}
              onClick={() => onPick(starter.prompt, starter.mode)}
              className='flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50'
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
                {STEEL_AI_MODULE_META[starter.module].label}
                {starter.mode === 'AGENT' ? ' · Build' : ''}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
