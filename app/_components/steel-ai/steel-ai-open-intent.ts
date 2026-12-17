/**
 * Which agent the user asked for last (`''` = the bare `/ai`, `null` = none
 * pending). Several clicks in a row leave the opener of an earlier agent
 * alive while the next route loads; when its get-or-create POST resolves late
 * it must not `router.replace` to that stale conversation, or the navigation
 * to the last clicked agent is overridden and the panel is left on the
 * skeleton. Module scope on purpose: it outlives the remounted openers.
 */
let requested: string | null = null

export function requestSteelAiAgent(agentId: string | null) {
  requested = agentId ?? ''
}

export function clearSteelAiAgentRequest(agentId: string | null) {
  if (requested === (agentId ?? '')) requested = null
}

/** True when nobody asked for a different agent than `agentId` since. */
export function isSteelAiAgentCurrent(agentId: string | null) {
  return requested === null || requested === (agentId ?? '')
}
