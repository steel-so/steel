import { readAgentAvatarConfig } from '@/src/lib/steel-agents/avatar'
import { AgentAvatar } from './steel-agent-avatar'

/**
 * Avatar of an agent from its stored `avatarConfig` (the DTO field). Safe
 * with null or legacy values: the default shape and colour are used.
 */
export function SteelAgentAvatarView({
  avatarConfig,
  size,
  className,
}: {
  avatarConfig: Record<string, unknown> | null | undefined
  size?: number
  className?: string
}) {
  const config = readAgentAvatarConfig(avatarConfig)
  return (
    <AgentAvatar
      config={config.definition}
      color={config.color}
      size={size}
      className={className}
    />
  )
}
