'use client'

import { validateAvatar } from 'open-bot-avatar'
import { useState } from 'react'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import {
  AVATAR_COLORS,
  AVATAR_EYE_SIZES,
  AVATAR_SHAPES,
  type AgentAvatarConfig,
  DEFAULT_AGENT_AVATAR_COLOR,
  DEFAULT_AGENT_AVATAR_SHAPE_ID,
} from '@/src/lib/steel-agents/avatar'
import type { AgentAvatarState } from '@/src/lib/steel-agents/avatar-state'
import { AgentAvatar } from './steel-agent-avatar'
import { AgentAvatarLive } from './steel-agent-avatar-live'
import { SteelAgentRadioChoice } from './steel-agent-radio-choice'

/** States the person can try on the preview (the preview only). */
const PREVIEW_STATES: { id: AgentAvatarState; label: string }[] = [
  { id: 'idle', label: 'Parado' },
  { id: 'thinking', label: 'Pensando' },
  { id: 'working', label: 'Trabalhando' },
  { id: 'waiting', label: 'Aguardando' },
  { id: 'blocked', label: 'Bloqueado' },
  { id: 'done', label: 'Concluído' },
]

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
  const shapeId = value.definition?.id ?? DEFAULT_AGENT_AVATAR_SHAPE_ID
  const color = value.color ?? DEFAULT_AGENT_AVATAR_COLOR
  const [previewState, setPreviewState] = useState<AgentAvatarState>('idle')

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
      value.definition ??
      AVATAR_SHAPES.find((s) => s.id === DEFAULT_AGENT_AVATAR_SHAPE_ID)
    if (!preset || !base) return
    const next = { ...base, eyes: { ...base.eyes, scale: preset.scale } }
    // A size that does not fit this silhouette is not offered.
    if (validateAvatar(next).ok) onChange({ ...value, definition: next })
  }

  return (
    <div className='space-y-5'>
      <div className='flex flex-col items-center gap-3'>
        <AgentAvatarLive
          config={value.definition}
          color={color}
          size={112}
          state={previewState}
          className='shrink-0'
          label='Prévia do avatar'
        />
        <fieldset
          aria-label='Estado da prévia'
          className='flex min-w-0 flex-wrap justify-center gap-1.5'
        >
          {PREVIEW_STATES.map((option) => (
            <SteelAgentRadioChoice
              key={option.id}
              name='avatar-preview-state'
              label={option.label}
              checked={previewState === option.id}
              onSelect={() => setPreviewState(option.id)}
              className={cn(
                'rounded-full border px-2.5 py-0.5 text-xs',
                previewState === option.id &&
                  'border-foreground bg-muted font-medium',
              )}
            >
              {option.label}
            </SteelAgentRadioChoice>
          ))}
        </fieldset>
        <p className='text-center text-muted-foreground text-xs'>
          Prévia animada: escolha um estado para ver o avatar em ação.
        </p>
      </div>

      <div className='grid gap-2'>
        <Label id='avatar-shape-label'>Formato</Label>
        <fieldset
          aria-labelledby='avatar-shape-label'
          className='flex min-w-0 flex-wrap gap-2'
        >
          {AVATAR_SHAPES.map((shape) => (
            <SteelAgentRadioChoice
              key={shape.id}
              name='avatar-shape'
              label={shape.name}
              checked={shapeId === shape.id}
              disabled={disabled}
              onSelect={() => pickShape(shape.id)}
              className={cn(
                'rounded-lg border-2 border-transparent p-1',
                shapeId === shape.id && 'border-foreground',
              )}
            >
              <AgentAvatar
                config={shape}
                color={color}
                size={44}
                label=''
              />
            </SteelAgentRadioChoice>
          ))}
        </fieldset>
      </div>

      <div className='grid gap-2'>
        <Label id='avatar-color-label'>Cor</Label>
        <fieldset
          aria-labelledby='avatar-color-label'
          className='flex min-w-0 flex-wrap gap-2'
        >
          {AVATAR_COLORS.map((option) => (
            <SteelAgentRadioChoice
              key={option.key}
              name='avatar-color'
              label={option.label}
              checked={color === option.hex}
              disabled={disabled}
              onSelect={() => onChange({ ...value, color: option.hex })}
              style={{ backgroundColor: option.hex }}
              className={cn(
                'size-8 rounded-full border-2 border-transparent',
                color === option.hex && 'border-foreground',
              )}
            />
          ))}
        </fieldset>
      </div>

      <div className='grid gap-2'>
        <Label id='avatar-eyes-label'>Olhos</Label>
        <fieldset
          aria-labelledby='avatar-eyes-label'
          className='flex min-w-0 gap-2'
        >
          {AVATAR_EYE_SIZES.map((size) => (
            <SteelAgentRadioChoice
              key={size.id}
              name='avatar-eyes'
              label={size.label}
              checked={eyeSizeOf(value) === size.id}
              disabled={disabled}
              onSelect={() => pickEyes(size.id)}
              className={cn(
                'rounded-md border px-3 py-1.5 text-sm',
                eyeSizeOf(value) === size.id &&
                  'border-foreground bg-muted font-medium',
              )}
            >
              {size.label}
            </SteelAgentRadioChoice>
          ))}
        </fieldset>
      </div>
    </div>
  )
}
