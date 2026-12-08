import { AsyncLocalStorage } from 'node:async_hooks'
import { currentRequestContext } from '@/src/lib/analytics/request-context'
import type { TimelineOrigin, TimelineRef } from './types'

/**
 * Who and why behind the writes of the current request or job. Set once at
 * the edges (`withAxiom`, the API v1 handler, the worker job wrapper) so the
 * Prisma capture extension attributes every field change without the
 * services knowing about it.
 */
export interface TimelineContext {
  origin: TimelineOrigin
  /** Overrides the user of the session (API token owner, impersonation). */
  actorUserId?: string | null
  /** Label of a non-user actor (`Automação X`, `IA`, `Sistema`). */
  actorLabel?: string
  /** Channel or reference (`api:v1`, `workflow:<id>`, `import:apollo`). */
  source?: string
  requestId?: string
  reason?: string
  /** When set, what the writes of this scope undo (AUTOMATION_REVERTED). */
  reverts?: { refType: string; refId: string; ref?: TimelineRef }
}

const storage = new AsyncLocalStorage<TimelineContext>()

export function runWithTimelineContext<T>(
  context: TimelineContext,
  fn: () => T,
): T {
  const parent = storage.getStore()
  return storage.run(parent ? { ...parent, ...context } : context, fn)
}

export function currentTimelineContext(): TimelineContext | undefined {
  return storage.getStore()
}

/** Adds to the current scope (no-op outside one), e.g. a reason typed by the user. */
export function annotateTimeline(patch: Partial<TimelineContext>): void {
  const store = storage.getStore()
  if (!store) return
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) (store as Record<string, unknown>)[key] = value
  }
}

export interface ResolvedTimelineActor {
  actorId: string | null
  actorLabel: string
  origin: TimelineOrigin
  source: string | null
  requestId: string | null
  reason: string | null
  reverts: TimelineContext['reverts'] | null
}

/**
 * The actor of a write happening now. The user comes from the context, else
 * from the session the request annotated; without any scope (a script, a
 * test) the write is a system one.
 */
export function resolveTimelineActor(): ResolvedTimelineActor {
  const ctx = storage.getStore()
  const userId =
    ctx?.actorUserId ?? (ctx ? currentRequestContext()?.userId : undefined)
  const origin: TimelineOrigin = ctx?.origin ?? 'SYSTEM'
  let actorLabel = ctx?.actorLabel
  if (!actorLabel) {
    if (userId) actorLabel = ''
    else if (origin === 'AI') actorLabel = 'IA'
    else if (origin === 'AUTOMATION') actorLabel = 'Automação'
    else actorLabel = 'Sistema'
  }
  return {
    actorId: userId ?? null,
    actorLabel,
    origin: userId && origin === 'SYSTEM' ? 'USER' : origin,
    source: ctx?.source ?? null,
    requestId: ctx?.requestId ?? null,
    reason: ctx?.reason ?? null,
    reverts: ctx?.reverts ?? null,
  }
}
