'use client'

import { useSyncExternalStore } from 'react'
import type { AgentAvatarState } from '@/src/lib/steel-agents/avatar-state'

/**
 * Avatar state per agent, shared by every avatar of that agent on screen
 * (sidebar, top bar, welcome, lists). The chat is the only publisher; the
 * avatars only subscribe to their own agent, so a change re-renders just
 * the avatars of that agent. No timers live here.
 */
const states = new Map<string, AgentAvatarState>()
const listeners = new Map<string, Set<() => void>>()

function emit(agentId: string) {
  for (const listener of listeners.get(agentId) ?? []) listener()
}

export function getAgentAvatarState(agentId: string): AgentAvatarState {
  return states.get(agentId) ?? 'idle'
}

export function setAgentAvatarState(agentId: string, state: AgentAvatarState) {
  if (getAgentAvatarState(agentId) === state) return
  if (state === 'idle') states.delete(agentId)
  else states.set(agentId, state)
  emit(agentId)
}

function subscribe(agentId: string, listener: () => void) {
  let set = listeners.get(agentId)
  if (!set) {
    set = new Set()
    listeners.set(agentId, set)
  }
  set.add(listener)
  return () => {
    set.delete(listener)
    if (set.size === 0) listeners.delete(agentId)
  }
}

/** State of one agent. Idle for an unknown agent or when `agentId` is null. */
export function useSharedAgentAvatarState(
  agentId: string | null | undefined,
): AgentAvatarState {
  return useSyncExternalStore(
    (listener) => (agentId ? subscribe(agentId, listener) : () => {}),
    () => (agentId ? getAgentAvatarState(agentId) : 'idle'),
    () => 'idle',
  )
}
