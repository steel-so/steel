'use client'

import type { AvatarDefinition } from 'open-bot-avatar'
import type { MountedAvatar } from 'open-bot-avatar/dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import { DEFAULT_AGENT_AVATAR_COLOR } from '@/src/lib/steel-agents/avatar'
import {
  AgentAvatar,
  resolveAgentAvatarDefinition,
} from './steel-agent-avatar'

/** The six states of the avatar lib (what the agent is doing). */
export type AgentAvatarLiveState =
  | 'idle'
  | 'thinking'
  | 'working'
  | 'waiting'
  | 'blocked'
  | 'done'

/** Finish of the body. Fluffy is the Steel default; flat is the lib's own. */
export type AgentAvatarMaterial = 'fluffy' | 'flat'

const DEFAULT_SIZE = 40

export interface AgentAvatarLiveProps {
  /** Geometry-only avatar definition. Invalid or missing uses the default. */
  config?: unknown
  size?: number
  /** Body color as #rgb or #rrggbb. */
  color?: string
  state?: AgentAvatarLiveState
  /** Fluffy unless told otherwise (render default, nothing is stored). */
  material?: AgentAvatarMaterial
  /**
   * One painted frame, no animation loop. Use it where many avatars share
   * the screen (lists, side bars, pickers).
   */
  still?: boolean
  className?: string
  /** Accessible name. Defaults to "Avatar do agente". */
  label?: string
}

interface AvatarLib {
  mountAvatar: typeof import('open-bot-avatar/dom').mountAvatar
  fluffy: import('open-bot-avatar/dom').AvatarMaterial
}

function materialOf(lib: AvatarLib, material: AgentAvatarMaterial) {
  return material === 'fluffy' ? lib.fluffy : 'flat'
}

/**
 * Animated avatar of an agent. The first render (and the server render) is
 * the static SVG; the lib (`open-bot-avatar/dom` + the fluffy material) is
 * loaded lazily after mount and takes over that spot. Props update the
 * mounted avatar without remounting it, and it is destroyed on unmount.
 * Motion follows `prefers-reduced-motion`. If the lib cannot mount (no
 * canvas, load failure), the static avatar stays.
 */
export function AgentAvatarLive({
  config,
  size = DEFAULT_SIZE,
  color = DEFAULT_AGENT_AVATAR_COLOR,
  state = 'idle',
  material = 'fluffy',
  still = false,
  className,
  label = 'Avatar do agente',
}: AgentAvatarLiveProps) {
  const key = JSON.stringify(resolveAgentAvatarDefinition(config))
  const definition = useMemo(() => JSON.parse(key) as AvatarDefinition, [key])
  const [live, setLive] = useState(false)
  const hostRef = useRef<HTMLSpanElement>(null)
  const avatarRef = useRef<MountedAvatar | null>(null)
  const libRef = useRef<AvatarLib | null>(null)
  const latest = { definition, color, state, material, still, label }
  const latestRef = useRef(latest)
  latestRef.current = latest

  useEffect(() => {
    let cancelled = false
    const host = hostRef.current
    if (!host) return
    Promise.all([
      import('open-bot-avatar/dom'),
      import('open-bot-avatar/materials/fluffy'),
    ])
      .then(([dom, materials]) => {
        if (cancelled) return
        const lib: AvatarLib = {
          mountAvatar: dom.mountAvatar,
          fluffy: materials.fluffy,
        }
        const now = latestRef.current
        libRef.current = lib
        avatarRef.current = lib.mountAvatar(host, {
          definition: now.definition,
          color: now.color,
          state: now.state,
          material: materialOf(lib, now.material),
          still: now.still,
          reducedMotion: 'system',
          label: now.label,
        })
        setLive(true)
      })
      .catch(() => {
        // Static avatar stays.
      })
    return () => {
      cancelled = true
      avatarRef.current?.destroy()
      avatarRef.current = null
    }
  }, [])

  useEffect(() => {
    const lib = libRef.current
    if (!lib) return
    avatarRef.current?.update({
      definition,
      color,
      state,
      material: materialOf(lib, material),
      still,
      label,
    })
  }, [definition, color, state, material, still, label])

  return (
    <span
      data-testid='agent-avatar-live'
      data-live={live ? 'true' : 'false'}
      className={className}
      style={{
        position: 'relative',
        display: 'inline-block',
        width: size,
        height: size,
      }}
    >
      {live ? null : (
        <AgentAvatar
          config={definition}
          color={color}
          size={size}
          label={label}
        />
      )}
      <span
        ref={hostRef}
        data-testid='agent-avatar-host'
        style={{
          position: 'absolute',
          inset: 0,
          visibility: live ? 'visible' : 'hidden',
        }}
      />
    </span>
  )
}
