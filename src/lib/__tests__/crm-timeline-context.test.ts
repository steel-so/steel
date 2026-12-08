import { describe, expect, it } from 'vitest'
import { runWithRequestContext } from '@/src/lib/analytics/request-context'
import {
  annotateTimeline,
  currentTimelineContext,
  resolveTimelineActor,
  runWithTimelineContext,
} from '@/src/lib/crm-timeline/context'
import {
  timelineContextFromJob,
  timelineContextFromRequest,
} from '@/src/lib/crm-timeline/request-origin'

describe('timeline context', () => {
  it('is empty outside a scope and resolves to the system', () => {
    expect(currentTimelineContext()).toBeUndefined()
    expect(resolveTimelineActor()).toMatchObject({
      actorId: null,
      actorLabel: 'Sistema',
      origin: 'SYSTEM',
    })
  })

  it('propagates across awaits and takes the user of the session', async () => {
    await runWithRequestContext({}, () =>
      runWithTimelineContext({ origin: 'USER', source: 'ui' }, async () => {
        await Promise.resolve()
        const ctx = currentTimelineContext()
        expect(ctx?.source).toBe('ui')
        // The session is resolved later in the request: read lazily.
        expect(resolveTimelineActor().actorId).toBeNull()
      }),
    )
    await runWithRequestContext({ userId: 'u1' }, () =>
      runWithTimelineContext({ origin: 'USER', source: 'ui' }, async () => {
        await new Promise((r) => setTimeout(r, 1))
        expect(resolveTimelineActor()).toMatchObject({
          actorId: 'u1',
          origin: 'USER',
        })
      }),
    )
  })

  it('uses the context user over the session (API token owner)', () => {
    runWithTimelineContext({ origin: 'API', actorUserId: 'owner' }, () => {
      expect(resolveTimelineActor()).toMatchObject({
        actorId: 'owner',
        origin: 'API',
      })
    })
  })

  it('labels automations, AI and reasons', () => {
    runWithTimelineContext(
      {
        origin: 'AUTOMATION',
        actorLabel: 'Automação Workflow X',
        reason: 'regra',
      },
      () => {
        expect(resolveTimelineActor()).toMatchObject({
          actorId: null,
          actorLabel: 'Automação Workflow X',
          reason: 'regra',
        })
      },
    )
    runWithTimelineContext({ origin: 'AI' }, () => {
      expect(resolveTimelineActor().actorLabel).toBe('IA')
    })
  })

  it('nests scopes and lets a scope annotate itself', () => {
    runWithTimelineContext({ origin: 'USER', source: 'ui' }, () => {
      annotateTimeline({ reason: 'cliente pediu' })
      runWithTimelineContext({ source: 'inner' } as never, () => {
        expect(currentTimelineContext()).toMatchObject({
          origin: 'USER',
          source: 'inner',
          reason: 'cliente pediu',
        })
      })
    })
    expect(() => annotateTimeline({ reason: 'x' })).not.toThrow()
  })

  it('carries what a scope reverts', () => {
    runWithTimelineContext(
      {
        origin: 'AUTOMATION',
        reverts: { refType: 'FIELD_CHANGE', refId: 'e1' },
      },
      () => {
        expect(resolveTimelineActor().reverts).toEqual({
          refType: 'FIELD_CHANGE',
          refId: 'e1',
        })
      },
    )
  })
})

describe('origin from the request and the job', () => {
  const req = (path: string, headers: Record<string, string> = {}) => ({
    url: `https://steel.test${path}`,
    headers: new Headers(headers),
  })

  it('classifies the public API, webhooks and the UI', () => {
    expect(timelineContextFromRequest(req('/api/v1/crm/leads'))).toMatchObject({
      origin: 'API',
    })
    expect(
      timelineContextFromRequest(req('/api/whatsapp/webhook/meta')),
    ).toMatchObject({ origin: 'WEBHOOK' })
    expect(timelineContextFromRequest(req('/api/crm/forms/abc'))).toMatchObject(
      {
        origin: 'WEBHOOK',
      },
    )
    expect(
      timelineContextFromRequest(req('/api/workspaces/w/crm/leads/l')),
    ).toMatchObject({ origin: 'USER', source: 'ui' })
  })

  it('reads the request id and the change reason', () => {
    const ctx = timelineContextFromRequest(
      req('/api/workspaces/w/crm/leads/l', {
        'x-request-id': 'r1',
        'x-change-reason': '  correção  ',
      }),
    )
    expect(ctx).toMatchObject({ requestId: 'r1', reason: 'correção' })
  })

  it('names the automation after the queue', () => {
    expect(timelineContextFromJob('crm-cadences', 42)).toEqual({
      origin: 'AUTOMATION',
      actorLabel: 'Automação crm-cadences',
      source: 'worker:crm-cadences',
      requestId: '42',
    })
  })
})
