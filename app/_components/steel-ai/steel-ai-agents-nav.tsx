'use client'

import { AiBrain01Icon, AiMagicIcon } from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { SteelAgentAvatarView } from '@/app/_components/steel-agents/steel-agent-avatar-view'
import { formatUsd } from '@/app/_components/steel-ai-usage/usage-format'
import { SteelIcon } from '@/components/icon/icon'
import { cn } from '@/lib/utils'
import {
  usePrefetchSteelAgent,
  useSteelAgents,
  useSteelAgentsUsage,
} from '@/src/hooks/use-steel-agents'
import type { SteelAgentDTO } from '@/types/steel-agent'
import { useSteelAiWorkspace } from './steel-ai-context'

/** Agents that can be talked to: chat or both modes, not paused. */
export function chatAgentsOf(agents: SteelAgentDTO[]): SteelAgentDTO[] {
  return agents
    .filter(
      (agent) =>
        agent.enabled && (agent.mode === 'CHAT' || agent.mode === 'BOTH'),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}

/**
 * "Conversar com": the default Steel IA and the workspace's chat agents.
 * Picking one starts a new chat with it (`?agent=`) and scopes the history
 * below to that agent. "Gerenciar agentes" is always there, so the list and
 * "Novo agente" stay reachable even before the first agent exists.
 */
export function SteelAiAgentsNav({
  agentId,
  onNavigate,
}: {
  /** Agent in focus (null = the default Steel IA). */
  agentId: string | null
  onNavigate?: () => void
}) {
  const { workspaceId, slug } = useSteelAiWorkspace()
  const agents = useSteelAgents(workspaceId)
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
            <AgentRow
              href={`/${slug}/ai`}
              label='Steel AI'
              active={agentId === null}
              onNavigate={onNavigate}
              leading={
                <SteelIcon
                  icon={AiMagicIcon}
                  strokeWidth={2}
                  className='size-4 shrink-0 text-muted-foreground'
                />
              }
            />
            {list.map((agent) => (
              <AgentRow
                key={agent.id}
                href={`/${slug}/ai?agent=${encodeURIComponent(agent.id)}`}
                label={agent.name}
                active={agentId === agent.id}
                onNavigate={onNavigate}
                cost={costs.get(agent.id) ?? null}
                onIntent={() => prefetchAgent(agent.id)}
                leading={
                  <SteelAgentAvatarView
                    avatarConfig={agent.avatarConfig}
                    size={20}
                    live
                    still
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
  onIntent,
  onNavigate,
}: {
  href: string
  label: string
  active: boolean
  leading: ReactNode
  /** Spend this month in USD (null = unknown or none). */
  cost?: number | null
  /** Pointer or focus on the row: warm what the destination needs. */
  onIntent?: () => void
  onNavigate?: () => void
}) {
  return (
    <li
      className={cn(
        'rounded-md transition-colors hover:bg-muted',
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
        className='flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50'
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
    </li>
  )
}
