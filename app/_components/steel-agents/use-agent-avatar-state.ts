'use client'

import { useEffect, useRef, useState } from 'react'
import {
  AGENT_AVATAR_DONE_MS,
  type AgentActivity,
  type AgentAvatarState,
  resolveAgentAvatarState,
} from '@/src/lib/steel-agents/avatar-state'

/**
 * Avatar state from the chat signals. Adds the "done" moment: when a reply
 * ends without a block, the state is `done` for a few seconds, then idle.
 */
export function useAgentAvatarState(
  activity: Omit<AgentActivity, 'justFinished'>,
): AgentAvatarState {
  const [justFinished, setJustFinished] = useState(false)
  const wasStreaming = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { isStreaming, blocked } = activity

  useEffect(() => {
    if (isStreaming) {
      wasStreaming.current = true
      if (timer.current) clearTimeout(timer.current)
      setJustFinished(false)
      return
    }
    if (!wasStreaming.current) return
    wasStreaming.current = false
    if (blocked) return
    setJustFinished(true)
    timer.current = setTimeout(
      () => setJustFinished(false),
      AGENT_AVATAR_DONE_MS,
    )
  }, [isStreaming, blocked])

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  return resolveAgentAvatarState({ ...activity, justFinished })
}
