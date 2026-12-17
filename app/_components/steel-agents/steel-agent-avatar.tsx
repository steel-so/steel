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
  /** Accessible name. Defaults to "Avatar do agente"; "" = decorative. */
  label?: string
}

/** Valid definition of a stored config, or the default shape. */
export function resolveAgentAvatarDefinition(config: unknown): AvatarDefinition {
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
  label = 'Avatar do agente',
}: AgentAvatarProps) {
  // An empty label marks the avatar as decorative (the lib does the same).
  const decorative = label === ''
  const svg = renderAvatarSvg(resolveAgentAvatarDefinition(config), { size, color })
  const style = { display: 'inline-block', width: size, height: size }
  if (decorative) {
    return (
      <span
        aria-hidden
        data-testid='agent-avatar'
        className={className}
        style={style}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    )
  }
  return (
    <span
      role='img'
      aria-label={label}
      data-testid='agent-avatar'
      className={className}
      style={style}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
