import { type AvatarDefinition, examples, validateAvatar } from 'open-bot-avatar'
import { CUSTOM_AGENT_COLORS } from './custom-agent'

/**
 * Visual of an agent as stored in `SteelAgent.avatarConfig`.
 *
 * `definition` is the geometry of the `open-bot-avatar` library (silhouette
 * and eyes), validated by `validateAvatar`; `color` is the body colour as hex.
 * Both are optional: a missing definition renders the default shape.
 */
export interface AgentAvatarConfig {
  color?: string
  definition?: AvatarDefinition
}

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/
const KEYS = new Set(['color', 'definition'])

/** Palette name ('blue') or hex to hex. Null when it is neither. */
export function resolveAvatarColor(value: unknown): string | null {
  if (typeof value !== 'string') return null
  if (HEX.test(value)) return value
  return CUSTOM_AGENT_COLORS.find((c) => c.key === value)?.hex ?? null
}

export type AvatarConfigResult =
  | { ok: true; value: AgentAvatarConfig }
  | { ok: false; message: string }

/**
 * Checks and normalizes a stored/submitted avatar config. Accepts the legacy
 * `{ color: 'blue' }` of the wizard (palette name becomes hex) and refuses
 * unknown fields and geometry the avatar lib rejects.
 */
export function parseAgentAvatarConfig(raw: unknown): AvatarConfigResult {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, message: 'O avatar do agente é inválido.' }
  }
  const input = raw as Record<string, unknown>
  if (Object.keys(input).some((key) => !KEYS.has(key))) {
    return { ok: false, message: 'O avatar tem campos desconhecidos.' }
  }
  const value: AgentAvatarConfig = {}
  if (input.color !== undefined) {
    const color = resolveAvatarColor(input.color)
    if (!color) return { ok: false, message: 'A cor do avatar é inválida.' }
    value.color = color
  }
  if (input.definition !== undefined) {
    const checked = validateAvatar(input.definition)
    if (!checked.ok) {
      return {
        ok: false,
        message: 'O formato ou os olhos do avatar não são válidos.',
      }
    }
    value.definition = checked.value
  }
  return { ok: true, value }
}

/** Safe read for rendering: never throws, invalid parts are dropped. */
export function readAgentAvatarConfig(raw: unknown): AgentAvatarConfig {
  const parsed = parseAgentAvatarConfig(raw)
  if (parsed.ok) return parsed.value
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    const color = resolveAvatarColor((raw as Record<string, unknown>).color)
    return color ? { color } : {}
  }
  return {}
}

/** Gallery of silhouettes of the library. */
export const AVATAR_SHAPES: AvatarDefinition[] = examples

export const AVATAR_EYE_SIZES = [
  { id: 'small', label: 'Pequenos', scale: 0.85 },
  { id: 'normal', label: 'Normais', scale: 1 },
  { id: 'large', label: 'Grandes', scale: 1.15 },
] as const
