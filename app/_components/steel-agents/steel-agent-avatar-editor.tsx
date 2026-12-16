'use client'

import { validateAvatar } from 'open-bot-avatar'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import {
  AVATAR_EYE_SIZES,
  AVATAR_SHAPES,
  type AgentAvatarConfig,
} from '@/src/lib/steel-agents/avatar'
import { CUSTOM_AGENT_COLORS } from '@/src/lib/steel-agents/custom-agent'
import { AgentAvatar } from './steel-agent-avatar'

const DEFAULT_SHAPE_ID = 'mug'

/** Eye size of a definition, as the closest preset. */
function eyeSizeOf(config: AgentAvatarConfig): string {
  const scale = config.definition?.eyes.scale ?? 1
  const closest = [...AVATAR_EYE_SIZES].sort(
    (a, b) => Math.abs(a.scale - scale) - Math.abs(b.scale - scale),
  )[0]
  return closest.id
}

/**
 * Editor of the avatar: shape (gallery of the library), colour and eyes.
 * Controlled; the parent saves `avatarConfig`.
 */
export function SteelAgentAvatarEditor({
  value,
  onChange,
  disabled = false,
}: {
  value: AgentAvatarConfig
  onChange: (next: AgentAvatarConfig) => void
  disabled?: boolean
}) {
  const shapeId = value.definition?.id ?? DEFAULT_SHAPE_ID
  const color = value.color ?? CUSTOM_AGENT_COLORS[0].hex

  function pickShape(id: string) {
    const shape = AVATAR_SHAPES.find((s) => s.id === id)
    if (!shape) return
    const scale = value.definition?.eyes.scale
    const next = scale ? { ...shape, eyes: { ...shape.eyes, scale } } : shape
    // The eyes keep their size when they still fit the new silhouette.
    onChange({
      ...value,
      definition: validateAvatar(next).ok ? next : shape,
    })
  }

  function pickEyes(id: string) {
    const preset = AVATAR_EYE_SIZES.find((s) => s.id === id)
    const base =
      value.definition ?? AVATAR_SHAPES.find((s) => s.id === DEFAULT_SHAPE_ID)
    if (!preset || !base) return
    const next = { ...base, eyes: { ...base.eyes, scale: preset.scale } }
    // A size that does not fit this silhouette is not offered.
    if (validateAvatar(next).ok) onChange({ ...value, definition: next })
  }

  return (
    <div className='space-y-5'>
      <div className='flex items-center gap-4'>
        <AgentAvatar
          config={value.definition}
          color={value.color}
          size={72}
          className='shrink-0 rounded-xl border bg-card p-1'
        />
        <p className='text-muted-foreground text-xs'>
          Prévia. O avatar aparece na lista de agentes e no chat.
        </p>
      </div>

      <div className='grid gap-2'>
        <Label id='avatar-shape-label'>Formato</Label>
        <div
          role='radiogroup'
          aria-labelledby='avatar-shape-label'
          className='flex flex-wrap gap-2'
        >
          {AVATAR_SHAPES.map((shape) => (
            <button
              key={shape.id}
              type='button'
              role='radio'
              aria-checked={shapeId === shape.id}
              aria-label={shape.name}
              disabled={disabled}
              onClick={() => pickShape(shape.id)}
              className={cn(
                'rounded-lg border-2 border-transparent p-1 outline-none focus-visible:border-ring',
                shapeId === shape.id && 'border-foreground',
              )}
            >
              <AgentAvatar config={shape} color={value.color} size={44} />
            </button>
          ))}
        </div>
      </div>

      <div className='grid gap-2'>
        <Label id='avatar-color-label'>Cor</Label>
        <div
          role='radiogroup'
          aria-labelledby='avatar-color-label'
          className='flex gap-2'
        >
          {CUSTOM_AGENT_COLORS.map((option) => (
            <button
              key={option.key}
              type='button'
              role='radio'
              aria-checked={color === option.hex}
              aria-label={option.label}
              disabled={disabled}
              onClick={() => onChange({ ...value, color: option.hex })}
              style={{ backgroundColor: option.hex }}
              className={cn(
                'size-8 rounded-full border-2 border-transparent outline-none focus-visible:ring-2 focus-visible:ring-ring',
                color === option.hex && 'border-foreground',
              )}
            />
          ))}
        </div>
      </div>

      <div className='grid gap-2'>
        <Label id='avatar-eyes-label'>Olhos</Label>
        <div
          role='radiogroup'
          aria-labelledby='avatar-eyes-label'
          className='flex gap-2'
        >
          {AVATAR_EYE_SIZES.map((size) => (
            <button
              key={size.id}
              type='button'
              role='radio'
              aria-checked={eyeSizeOf(value) === size.id}
              disabled={disabled}
              onClick={() => pickEyes(size.id)}
              className={cn(
                'rounded-md border px-3 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
                eyeSizeOf(value) === size.id &&
                  'border-foreground bg-muted font-medium',
              )}
            >
              {size.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
