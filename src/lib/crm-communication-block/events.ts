export type CommunicationBlockEvent = {
  workspaceId: string
  action: 'blocked' | 'unblocked' | 'imported'
  actorId: string | null
  blockId?: string
  kind?: string
  value?: string
  reason?: string
  count?: number
}

type Listener = (event: CommunicationBlockEvent) => void | Promise<void>

const listeners = new Set<Listener>()

/**
 * Hook point for the unified CRM timeline (`src/lib/crm-timeline`, not in
 * this branch yet): it subscribes once and records an entry per event.
 * Listener failures never reach the block operation that emitted.
 */
export function onCommunicationBlockEvent(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export async function emitCommunicationBlockEvent(
  event: CommunicationBlockEvent,
): Promise<void> {
  for (const listener of listeners) {
    try {
      await listener(event)
    } catch {
      // A timeline failure must not undo or fail a block change.
    }
  }
}
