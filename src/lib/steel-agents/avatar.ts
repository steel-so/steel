import { type AvatarDefinition, examples, validateAvatar } from 'open-bot-avatar'
import { EXTRA_AVATAR_SHAPES } from './avatar-shapes'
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

/** Gallery of silhouettes: the library ones plus the extra built-ins. */
export const AVATAR_SHAPES: AvatarDefinition[] = [
  ...examples,
  ...EXTRA_AVATAR_SHAPES,
]

/** Body colours offered by the avatar editor (hex is what gets stored). */
export const AVATAR_COLORS = [
  { key: 'blue', label: 'Azul', hex: '#3b82f6' },
  { key: 'red', label: 'Vermelho', hex: '#ef4444' },
  { key: 'orange', label: 'Laranja', hex: '#f97316' },
  { key: 'yellow', label: 'Amarelo', hex: '#eab308' },
  { key: 'lime', label: 'Lima', hex: '#84cc16' },
  { key: 'green', label: 'Verde', hex: '#22c55e' },
  { key: 'teal', label: 'Turquesa', hex: '#14b8a6' },
  { key: 'sky', label: 'Celeste', hex: '#38bdf8' },
  { key: 'royal', label: 'Safira', hex: '#2563eb' },
  { key: 'navy', label: 'Marinho', hex: '#3730a3' },
  { key: 'indigo', label: 'Índigo', hex: '#6366f1' },
  { key: 'violet', label: 'Violeta', hex: '#8b5cf6' },
  { key: 'magenta', label: 'Magenta', hex: '#d946ef' },
  { key: 'pink', label: 'Rosa', hex: '#f472b6' },
  { key: 'crimson', label: 'Carmim', hex: '#be123c' },
  { key: 'brown', label: 'Marrom', hex: '#92400e' },
  { key: 'sand', label: 'Areia', hex: '#d6b98c' },
  { key: 'gray', label: 'Cinza', hex: '#9ca3af' },
] as const

/**
 * Look of an agent with no stored `avatarConfig`: the sidebar, the chat and
 * the editor all start from this, so what the editor opens on is what the
 * rest of the app shows.
 */
export const DEFAULT_AGENT_AVATAR_COLOR = '#f97316'
export const DEFAULT_AGENT_AVATAR_SHAPE_ID = 'mug'

export const AVATAR_EYE_SIZES = [
  { id: 'small', label: 'Pequenos', scale: 0.85 },
  { id: 'normal', label: 'Normais', scale: 1 },
  { id: 'large', label: 'Grandes', scale: 1.15 },
] as const
