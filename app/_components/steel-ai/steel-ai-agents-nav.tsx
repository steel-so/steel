'use client'

import { AiMagicIcon } from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { SteelAgentAvatarView } from '@/app/_components/steel-agents/steel-agent-avatar-view'
import { SteelIcon } from '@/components/icon/icon'
import { cn } from '@/lib/utils'
import { useSteelAgents } from '@/src/hooks/use-steel-agents'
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
 * below to that agent. Without agents (or without access to them) it renders
 * nothing, so the sidebar stays as it was.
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
  const list = chatAgentsOf(agents.data ?? [])
  if (list.length === 0) return null

  return (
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
            leading={
              <SteelAgentAvatarView
                avatarConfig={agent.avatarConfig}
                size={20}
              />
            }
          />
        ))}
      </ul>
    </nav>
  )
}

function AgentRow({
  href,
  label,
  active,
  leading,
  onNavigate,
}: {
  href: string
  label: string
  active: boolean
  leading: ReactNode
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
        onClick={onNavigate}
        aria-current={active ? 'true' : undefined}
        title={label}
        className='flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50'
      >
        {leading}
        <span className='truncate'>{label}</span>
      </Link>
    </li>
  )
}
