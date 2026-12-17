import { memo } from 'react'
import { readAgentAvatarConfig } from '@/src/lib/steel-agents/avatar'
import { useSharedAgentAvatarState } from './agent-avatar-state-store'
import { AgentAvatar } from './steel-agent-avatar'
import {
  AgentAvatarLive,
  type AgentAvatarLiveState,
} from './steel-agent-avatar-live'

/**
 * Avatar of an agent from its stored `avatarConfig` (the DTO field). Safe
 * with null or legacy values: the default shape and colour are used.
 *
 * - default: static flat SVG (server-safe, cheapest);
 * - `live` + `state`: animated Fluffy, for the one or few avatars on screen;
 * - `live` + `still`: one painted Fluffy frame (only for the editor gallery).
 *
 * With `agentId`, a live avatar follows the shared state of that agent (the
 * chat publishes it), so every avatar of the same agent shows the same
 * state. An explicit `state` wins. Memoized: a list does not re-render when
 * one agent changes state.
 */
function SteelAgentAvatarViewImpl({
  agentId,
  avatarConfig,
  size,
  className,
  live = false,
  state,
  still,
}: {
  agentId?: string | null
  avatarConfig: Record<string, unknown> | null | undefined
  size?: number
  className?: string
  live?: boolean
  state?: AgentAvatarLiveState
  still?: boolean
}) {
  const config = readAgentAvatarConfig(avatarConfig)
  const sharedState = useSharedAgentAvatarState(live ? agentId : null)
  if (live) {
    return (
      <AgentAvatarLive
        config={config.definition}
        color={config.color}
        size={size}
        className={className}
        state={state ?? sharedState}
        still={still}
      />
    )
  }
  return (
    <AgentAvatar
      config={config.definition}
      color={config.color}
      size={size}
      className={className}
    />
  )
}

export const SteelAgentAvatarView = memo(SteelAgentAvatarViewImpl)
