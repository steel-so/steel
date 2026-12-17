'use client'

import { AiBrain01Icon, Clock01Icon } from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { SteelAgentAvatarView } from '@/app/_components/steel-agents/steel-agent-avatar-view'
import { formatUsd } from '@/app/_components/steel-ai-usage/usage-format'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import {
  usePrefetchSteelAgent,
  useSteelAgents,
  useSteelAgentsUsage,
} from '@/src/hooks/use-steel-agents'
import type { SteelAgentDTO } from '@/types/steel-agent'
import { useSteelAiWorkspace } from './steel-ai-context'
import { SteelAiHistory } from './steel-ai-history'
import { requestSteelAiAgent } from './steel-ai-open-intent'

/**
 * Agents that can be talked to: chat or both modes, not paused. The Steel AI
 * system agent comes first, the others by name.
 */
export function chatAgentsOf(agents: SteelAgentDTO[]): SteelAgentDTO[] {
  return agents
    .filter(
      (agent) =>
        agent.enabled && (agent.mode === 'CHAT' || agent.mode === 'BOTH'),
    )
    .sort(
      (a, b) =>
        Number(b.isSystem) - Number(a.isSystem) ||
        a.name.localeCompare(b.name, 'pt-BR'),
    )
}

/**
 * "Conversar com": one row per chat agent, the Steel AI system agent being
 * one of them (ADR 0079). Picking one opens its conversation (`?agent=`).
 * "Gerenciar agentes" is always there, so the list and "Novo agente" stay
 * reachable.
 */
export function SteelAiAgentsNav({
  agentId,
  onNavigate,
}: {
  /** Agent in focus (null = none picked yet: the Steel AI system agent). */
  agentId: string | null
  onNavigate?: () => void
}) {
  const { workspaceId, slug } = useSteelAiWorkspace()
  const agents = useSteelAgents(workspaceId, true, true)
  const usage = useSteelAgentsUsage(workspaceId)
  const prefetchAgent = usePrefetchSteelAgent(workspaceId)
  const list = chatAgentsOf(agents.data ?? [])
  const costs = new Map((usage.data ?? []).map((c) => [c.agentId, c.costUsd]))

  return (
    <div className='space-y-2'>
      {list.length > 0 ? (
        <nav aria-label='Conversar com' className='space-y-0.5'>
          <h4 className='px-2 pb-1 font-medium text-muted-foreground text-xs'>
            Conversar com
          </h4>
          <ul className='space-y-0.5'>
            {list.map((agent) => (
              <AgentRow
                key={agent.id}
                href={`/${slug}/ai?agent=${encodeURIComponent(agent.id)}`}
                label={agent.name}
                active={
                  agentId === agent.id || (agentId === null && agent.isSystem)
                }
                onNavigate={() => {
                  requestSteelAiAgent(agent.id)
                  onNavigate?.()
                }}
                cost={costs.get(agent.id) ?? null}
                history={{ agentId: agent.id }}
                onIntent={() => prefetchAgent(agent.id)}
                leading={
                  <SteelAgentAvatarView
                    agentId={agent.id}
                    avatarConfig={agent.avatarConfig}
                    size={20}
                    live
                  />
                }
              />
            ))}
          </ul>
        </nav>
      ) : null}
      <Link
        href={`/${slug}/ai/agentes`}
        prefetch
        onClick={onNavigate}
        className='flex items-center gap-2 rounded-md px-2 py-1.5 text-muted-foreground text-sm outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50'
      >
        <SteelIcon
          icon={AiBrain01Icon}
          strokeWidth={2}
          className='size-4 shrink-0'
        />
        Gerenciar agentes
      </Link>
    </div>
  )
}

function AgentRow({
  href,
  label,
  active,
  leading,
  cost = null,
  history,
  onIntent,
  onNavigate,
}: {
  href: string
  label: string
  active: boolean
  leading: ReactNode
  /** Spend this month in USD (null = unknown or none). */
  cost?: number | null
  /** Agent whose read-only history the "Histórico" action opens. */
  history: { agentId: string }
  /** Pointer or focus on the row: warm what the destination needs. */
  onIntent?: () => void
  onNavigate?: () => void
}) {
  return (
    <li
      className={cn(
        'group/item relative rounded-md transition-colors hover:bg-muted',
        active && 'bg-secondary',
      )}
    >
      <Link
        href={href}
        prefetch
        onClick={onNavigate}
        onPointerEnter={onIntent}
        onFocus={onIntent}
        aria-current={active ? 'true' : undefined}
        title={label}
        className='flex min-w-0 items-center gap-2 rounded-md py-1.5 pr-8 pl-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50'
      >
        <span aria-hidden className='flex shrink-0 items-center'>
          {leading}
        </span>
        <span className='min-w-0 flex-1 truncate'>{label}</span>
        {cost !== null && cost > 0 ? (
          <span
            title='Gasto neste mês'
            className='shrink-0 text-muted-foreground text-xs tabular-nums'
          >
            {formatUsd(cost)}
          </span>
        ) : null}
      </Link>
      <Popover>
        <PopoverTrigger
          render={
            <Button
              variant='ghost'
              size='icon-xs'
              aria-label={`Histórico de ${label}`}
              className='-translate-y-1/2 absolute top-1/2 right-1 opacity-100 pointer-fine:opacity-0 pointer-fine:focus-visible:opacity-100 pointer-fine:group-focus-within/item:opacity-100 pointer-fine:group-hover/item:opacity-100 pointer-fine:data-popup-open:opacity-100'
            >
              <SteelIcon icon={Clock01Icon} strokeWidth={2} />
            </Button>
          }
        />
        <PopoverContent align='start' className='w-64 gap-2 p-3'>
          <PopoverHeader>
            <PopoverTitle>Histórico</PopoverTitle>
          </PopoverHeader>
          <SteelAiHistory agentId={history.agentId} onNavigate={onNavigate} />
        </PopoverContent>
      </Popover>
    </li>
  )
}
