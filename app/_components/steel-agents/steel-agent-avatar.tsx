import {
  type AvatarDefinition,
  getExample,
  renderAvatarSvg,
  validateAvatar,
} from 'open-bot-avatar'

const DEFAULT_SIZE = 40
const FALLBACK_ID = 'mug'

export interface AgentAvatarProps {
  /** Geometry-only avatar definition (JSON). Invalid or missing falls back to the default. */
  config?: unknown
  size?: number
  /** Body color as #rgb or #rrggbb. Invalid values fall back to the library default. */
  color?: string
  className?: string
}

function resolveDefinition(config: unknown): AvatarDefinition {
  if (config != null) {
    const result = validateAvatar(config)
    if (result.ok) return result.value
  }
  return getExample(FALLBACK_ID) as AvatarDefinition
}

/**
 * Static avatar of an agent. Server-safe (no hooks, no DOM).
 * The SVG string comes from `renderAvatarSvg`, which serializes validated
 * geometry as numbers and accepts only hex colors, so it carries no markup
 * from user input.
 */
export function AgentAvatar({
  config,
  size = DEFAULT_SIZE,
  color,
  className,
}: AgentAvatarProps) {
  const svg = renderAvatarSvg(resolveDefinition(config), { size, color })
  return (
    <span
      role='img'
      aria-label='Avatar do agente'
      data-testid='agent-avatar'
      className={className}
      style={{ display: 'inline-block', width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
