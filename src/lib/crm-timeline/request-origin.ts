import type { TimelineContext } from './context'

const REASON_HEADER = 'x-change-reason'

/**
 * Timeline context of an HTTP request, from its path: the public API v1 is
 * `API`, provider callbacks are `WEBHOOK`, public forms and integration keys
 * are `WEBHOOK` too (no signed-in user), everything else is a person in the UI.
 */
export function timelineContextFromRequest(
  req: Pick<Request, 'url' | 'headers'>,
): TimelineContext {
  let pathname = ''
  try {
    pathname = new URL(req.url).pathname
  } catch {
    pathname = ''
  }
  const requestId =
    req.headers.get('x-request-id') ??
    req.headers.get('x-vercel-id') ??
    undefined
  const reason =
    req.headers.get(REASON_HEADER)?.trim().slice(0, 300) || undefined
  const base = { requestId, reason }

  if (pathname.startsWith('/api/v1/')) {
    return { ...base, origin: 'API', source: 'api:v1' }
  }
  if (/\/webhooks?(\/|$)/.test(pathname)) {
    return { ...base, origin: 'WEBHOOK', source: `webhook:${pathname}` }
  }
  if (pathname.startsWith('/api/crm/')) {
    return { ...base, origin: 'WEBHOOK', source: 'public-api' }
  }
  return { ...base, origin: 'USER', source: 'ui' }
}

/** Context of a BullMQ job: an automation named after its queue. */
export function timelineContextFromJob(
  queue: string,
  jobId?: string | number | null,
): TimelineContext {
  return {
    origin: 'AUTOMATION',
    actorLabel: `Automação ${queue}`,
    source: `worker:${queue}`,
    requestId: jobId ? String(jobId) : undefined,
  }
}
