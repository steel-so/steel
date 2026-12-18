'use client'

import { BotIcon } from '@hugeicons-pro/core-stroke-rounded'
import { SteelIcon } from '@/components/icon/icon'
import { cn } from '@/lib/utils'
import { MAX_MENTIONS_PER_MESSAGE } from '@/src/lib/steel-agents/mention'
import type { SteelAgentDTO } from '@/types/steel-agent'

/** What the "@" picker needs from an agent. */
export type SteelAiMentionOption = Pick<
  SteelAgentDTO,
  'id' | 'name' | 'description'
>

export const MENTION_PICKER_MAX = 6

/**
 * The agents a person may mention from a chat (ADR 0081): not the system
 * agent, not the agent of this chat, only enabled ones that accept chat. The
 * server checks again; this only keeps the list honest.
 */
export function mentionableAgents(
  agents: SteelAgentDTO[] | undefined,
  chatAgentId: string | null | undefined,
  runner: { userId?: string; canManage: boolean },
): SteelAiMentionOption[] {
  return (agents ?? [])
    .filter(
      (agent) =>
        // Same rule as "Executar": the person owns it or manages agents.
        (runner.canManage ||
          (runner.userId !== undefined && agent.owner?.id === runner.userId)) &&
        !agent.isSystem &&
        agent.enabled &&
        agent.mode !== 'AUTONOMOUS' &&
        agent.id !== chatAgentId,
    )
    .map(({ id, name, description }) => ({ id, name, description }))
}

/**
 * The "@" being typed right before the caret: it starts the text or follows
 * whitespace, and has no space yet. Anything else closes the picker.
 */
export function mentionTriggerOf(
  value: string,
  caret: number,
): { start: number; query: string } | null {
  const before = value.slice(0, caret)
  const match = /(^|\s)@([^\s@]*)$/.exec(before)
  if (!match) return null
  return {
    start: before.length - match[2].length - 1,
    query: match[2].toLowerCase(),
  }
}

/** Names starting with the query first, then names containing it. */
export function filterMentionOptions(
  options: SteelAiMentionOption[],
  query: string,
): SteelAiMentionOption[] {
  const lower = (o: SteelAiMentionOption) => o.name.toLowerCase()
  const prefix = options.filter((o) => lower(o).startsWith(query))
  const text = options.filter(
    (o) => !prefix.includes(o) && query.length > 0 && lower(o).includes(query),
  )
  return [...prefix, ...text].slice(0, MENTION_PICKER_MAX)
}

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const mentionPattern = (name: string) =>
  new RegExp(`(^|\\s)@${escapeRegExp(name)}(?=$|\\s|[.,;:!?])`, 'i')

/**
 * Agents named with "@Nome" in the draft (the chips). The text is the source
 * of truth: erasing the "@Nome" drops the mention. At most three.
 */
export function mentionedAgents(
  value: string,
  options: SteelAiMentionOption[] | undefined,
): SteelAiMentionOption[] {
  if (!options || !value.includes('@')) return []
  return options
    .filter((option) => mentionPattern(option.name).test(value))
    .slice(0, MAX_MENTIONS_PER_MESSAGE)
}

/** The draft without the "@Nome" of one agent (chip removed). */
export function withoutMention(value: string, name: string): string {
  return value
    .replace(
      new RegExp(`(^|\\s)@${escapeRegExp(name)}(?=$|\\s|[.,;:!?])\\s?`, 'i'),
      '$1',
    )
    .replace(/\s{2,}/g, ' ')
}

export const mentionOptionId = (listId: string, index: number) =>
  `${listId}-mention-${index}`

/** Listbox above the composer while the user types "@…". */
export function SteelAiMentionPicker({
  id,
  options,
  activeIndex,
  onPick,
  onActiveChange,
}: {
  id: string
  options: SteelAiMentionOption[]
  activeIndex: number
  onPick: (option: SteelAiMentionOption) => void
  onActiveChange: (index: number) => void
}) {
  return (
    <div className='absolute inset-x-0 bottom-full z-20 mb-2 overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-md'>
      <p className='border-border/70 border-b px-3 py-1.5 text-[11px] text-muted-foreground'>
        Agentes — ↑↓ para escolher, Enter para mencionar, Esc para fechar
      </p>
      <div
        id={id}
        role='listbox'
        aria-label='Agentes'
        className='max-h-64 overflow-y-auto p-1'
      >
        {options.map((option, index) => (
          <div
            key={option.id}
            id={mentionOptionId(id, index)}
            role='option'
            aria-selected={index === activeIndex}
            tabIndex={-1}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => onActiveChange(index)}
            onClick={() => onPick(option)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onPick(option)
            }}
            className={cn(
              'flex cursor-pointer items-start gap-2 rounded-lg px-2.5 py-1.5 text-sm',
              index === activeIndex && 'bg-muted',
            )}
          >
            <SteelIcon
              icon={BotIcon}
              strokeWidth={2}
              aria-hidden
              className='mt-0.5 size-4 shrink-0 text-muted-foreground'
            />
            <span className='min-w-0 flex-1'>
              <span className='block truncate font-medium'>{option.name}</span>
              {option.description ? (
                <span className='line-clamp-1 text-muted-foreground text-xs'>
                  {option.description}
                </span>
              ) : null}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
