'use client'

import { useCallback, useEffect, useState } from 'react'

export interface RevertLink {
  leadId: string
  eventId: string
}

/**
 * The `?record=<leadId>&revert=<historyId>` link of an automatic stage change
 * notice. Read once on load; `clear` drops `revert` from the URL (without
 * navigating) so a refresh does not ask again.
 */
export function useRevertTarget() {
  const [target, setTarget] = useState<RevertLink | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const eventId = params.get('revert')
    const leadId = params.get('record') ?? params.get('selected')
    if (eventId && leadId) setTarget({ leadId, eventId })
  }, [])

  const clear = useCallback(() => {
    setTarget(null)
    const url = new URL(window.location.href)
    if (!url.searchParams.has('revert')) return
    url.searchParams.delete('revert')
    window.history.replaceState(window.history.state, '', url)
  }, [])

  return [target, clear] as const
}
