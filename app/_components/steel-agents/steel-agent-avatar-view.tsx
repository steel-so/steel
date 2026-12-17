import { readAgentAvatarConfig } from '@/src/lib/steel-agents/avatar'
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
 * - `live` + `still`: one painted Fluffy frame, for lists and pickers.
 */
export function SteelAgentAvatarView({
  avatarConfig,
  size,
  className,
  live = false,
  state,
  still,
}: {
  avatarConfig: Record<string, unknown> | null | undefined
  size?: number
  className?: string
  live?: boolean
  state?: AgentAvatarLiveState
  still?: boolean
}) {
  const config = readAgentAvatarConfig(avatarConfig)
  if (live) {
    return (
      <AgentAvatarLive
        config={config.definition}
        color={config.color}
        size={size}
        className={className}
        state={state}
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
