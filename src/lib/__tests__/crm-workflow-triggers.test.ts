import { describe, expect, it } from 'vitest'
import {
  buildTriggerPayload,
  CRM_WORKFLOW_SYSTEM_TRIGGER_TYPES,
  CRM_WORKFLOW_TRIGGER_REGISTRY,
  defaultTriggerDataFor,
  findTriggerEntry,
  findTriggerEntryForData,
  isSystemTriggerType,
  matchesSystemTrigger,
  SYSTEM_TRIGGER_LABELS,
  SystemTriggerDataSchema,
  scoreChangeMatches,
  triggerDedupeKey,
  triggerWaitMs,
} from '@/src/lib/crm-workflow/triggers'
import {
  CRM_WORKFLOW_TRIGGER_TYPES,
  CrmWorkflowTriggerDataSchema,
} from '@/src/schemas/crm-workflow.schema'

function payloadOf(
  kind: (typeof CRM_WORKFLOW_SYSTEM_TRIGGER_TYPES)[number],
  overrides: Partial<Parameters<typeof buildTriggerPayload>[1]> = {},
) {
  return buildTriggerPayload(kind, {
    workspaceId: 'ws1',
    refId: 'ref1',
    ...overrides,
  })
}

describe('trigger registry', () => {
  it('lists the 14 requested triggers plus the reused lead-created', () => {
    expect(CRM_WORKFLOW_SYSTEM_TRIGGER_TYPES).toHaveLength(14)
    expect(CRM_WORKFLOW_TRIGGER_REGISTRY).toHaveLength(15)
    expect(CRM_WORKFLOW_TRIGGER_REGISTRY[0]?.id).toBe('lead-created')
  })

  it('has unique ids and a pt-BR label and description for every entry', () => {
    const ids = CRM_WORKFLOW_TRIGGER_REGISTRY.map((entry) => entry.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const entry of CRM_WORKFLOW_TRIGGER_REGISTRY) {
      expect(entry.label.length).toBeGreaterThan(3)
      expect(entry.description.length).toBeGreaterThan(10)
      expect(entry.payloadFields.length).toBeGreaterThan(0)
    }
  })

  it('exposes every system kind in the workflow trigger enum', () => {
    for (const kind of CRM_WORKFLOW_SYSTEM_TRIGGER_TYPES) {
      expect(CRM_WORKFLOW_TRIGGER_TYPES).toContain(kind)
      expect(SYSTEM_TRIGGER_LABELS[kind]).toBeTruthy()
    }
  })

  it('stores lead-created as the existing record-is-created lead trigger', () => {
    const entry = findTriggerEntry('lead-created')
    expect(entry?.emission).toBe('existing')
    if (!entry) throw new Error('lead-created is not in the registry')
    const data = defaultTriggerDataFor(entry)
    expect(data).toEqual({ type: 'record-is-created', entity: 'lead' })
    expect(CrmWorkflowTriggerDataSchema.safeParse(data).success).toBe(true)
    expect(findTriggerEntryForData(data as { type: string })?.id).toBe(
      'lead-created',
    )
  })

  it('does not treat other record triggers as lead-created', () => {
    expect(
      findTriggerEntryForData({ type: 'record-is-created', entity: 'person' }),
    ).toBeUndefined()
  })

  it('builds default data that the workflow trigger schema accepts', () => {
    for (const kind of CRM_WORKFLOW_SYSTEM_TRIGGER_TYPES) {
      const entry = findTriggerEntry(kind)
      if (!entry) throw new Error(`${kind} is not in the registry`)
      const parsed = CrmWorkflowTriggerDataSchema.safeParse(
        defaultTriggerDataFor(entry),
      )
      expect(parsed.success, kind).toBe(true)
    }
  })

  it('marks the two timer triggers as scans', () => {
    const scans = CRM_WORKFLOW_TRIGGER_REGISTRY.filter(
      (entry) => entry.emission === 'scan',
    ).map((entry) => entry.id)
    expect(scans.sort()).toEqual(['contract-expiring', 'no-response'])
  })

  it('recognises system trigger types', () => {
    expect(isSystemTriggerType('link-clicked')).toBe(true)
    expect(isSystemTriggerType('webhook')).toBe(false)
  })
})

describe('config schemas', () => {
  it('applies the defaults of no-response, score and contract triggers', () => {
    expect(SystemTriggerDataSchema.parse({ type: 'no-response' })).toEqual({
      type: 'no-response',
      waitAmount: 24,
      waitUnit: 'hours',
    })
    expect(
      SystemTriggerDataSchema.parse({ type: 'lead-score-changed' }),
    ).toEqual({ type: 'lead-score-changed', operator: 'changed', value: 0 })
    expect(
      SystemTriggerDataSchema.parse({ type: 'contract-expiring' }),
    ).toEqual({ type: 'contract-expiring', daysBefore: 30 })
  })

  it('rejects out of range or unknown config', () => {
    expect(
      SystemTriggerDataSchema.safeParse({
        type: 'no-response',
        waitAmount: 0,
      }).success,
    ).toBe(false)
    expect(
      SystemTriggerDataSchema.safeParse({
        type: 'contract-expiring',
        daysBefore: 400,
      }).success,
    ).toBe(false)
    expect(
      SystemTriggerDataSchema.safeParse({
        type: 'message-read',
        channel: 'SMS',
      }).success,
    ).toBe(false)
  })
})

describe('buildTriggerPayload()', () => {
  it('returns the stable base fields with nulls for what is unknown', () => {
    const payload = payloadOf('message-delivered', {
      occurredAt: new Date('2026-12-01T10:00:00.000Z'),
      channel: 'WHATSAPP',
      data: { messageId: 'm1' },
    })
    expect(payload).toMatchObject({
      event: 'message-delivered',
      workspaceId: 'ws1',
      entityType: 'message',
      entityId: null,
      leadId: null,
      personId: null,
      channel: 'WHATSAPP',
      source: null,
      refId: 'ref1',
      occurredAt: '2026-12-01T10:00:00.000Z',
      data: { messageId: 'm1' },
    })
    expect(payload.record).toEqual({
      id: 'ref1',
      leadId: null,
      personId: null,
      messageId: 'm1',
    })
  })

  it('defaults the entity type from the registry and keeps given ids', () => {
    const payload = payloadOf('proposal-sent', {
      entityId: 'doc1',
      leadId: 'lead1',
      personId: 'p1',
    })
    expect(payload.entityType).toBe('document')
    expect(payload.record).toMatchObject({
      id: 'doc1',
      leadId: 'lead1',
      personId: 'p1',
    })
  })

  it('builds a dedupe key per kind and event', () => {
    expect(triggerDedupeKey('link-clicked', 'abc')).toBe('link-clicked:abc')
    expect(triggerDedupeKey('link-clicked', 'x'.repeat(500)).length).toBe(300)
  })
})

describe('matchesSystemTrigger()', () => {
  it('never matches another kind', () => {
    expect(
      matchesSystemTrigger(
        { type: 'message-read' },
        payloadOf('message-delivered'),
      ),
    ).toBe(false)
  })

  it('filters by channel and source', () => {
    const config = {
      type: 'message-delivered',
      channel: 'EMAIL',
      source: 'campaign',
    } as const
    expect(
      matchesSystemTrigger(
        config,
        payloadOf('message-delivered', {
          channel: 'EMAIL',
          source: 'campaign',
        }),
      ),
    ).toBe(true)
    expect(
      matchesSystemTrigger(
        config,
        payloadOf('message-delivered', {
          channel: 'WHATSAPP',
          source: 'campaign',
        }),
      ),
    ).toBe(false)
    expect(
      matchesSystemTrigger(
        config,
        payloadOf('message-delivered', { channel: 'EMAIL', source: 'cadence' }),
      ),
    ).toBe(false)
  })

  it('matches the url of a link click case-insensitively', () => {
    const config = { type: 'link-clicked', urlContains: '/Precos' } as const
    expect(
      matchesSystemTrigger(
        config,
        payloadOf('link-clicked', {
          data: { url: 'https://x.com/precos?a=1' },
        }),
      ),
    ).toBe(true)
    expect(
      matchesSystemTrigger(
        config,
        payloadOf('link-clicked', { data: { url: 'https://x.com/home' } }),
      ),
    ).toBe(false)
    expect(
      matchesSystemTrigger(config, payloadOf('link-clicked', { data: {} })),
    ).toBe(false)
  })

  it('matches a button by label or payload', () => {
    const config = { type: 'button-clicked', buttonContains: 'saber' } as const
    expect(
      matchesSystemTrigger(
        config,
        payloadOf('button-clicked', {
          data: { buttonText: 'Quero saber mais' },
        }),
      ),
    ).toBe(true)
    expect(
      matchesSystemTrigger(
        config,
        payloadOf('button-clicked', { data: { buttonPayload: 'btn_saber' } }),
      ),
    ).toBe(true)
    expect(
      matchesSystemTrigger(
        config,
        payloadOf('button-clicked', { data: { buttonText: 'Parar' } }),
      ),
    ).toBe(false)
  })

  it('matches the interest signal and the goal metric', () => {
    expect(
      matchesSystemTrigger(
        { type: 'commercial-interest-detected', signal: 'price_requested' },
        payloadOf('commercial-interest-detected', {
          data: { signals: ['info_requested', 'price_requested'] },
        }),
      ),
    ).toBe(true)
    expect(
      matchesSystemTrigger(
        { type: 'commercial-interest-detected', signal: 'demo_requested' },
        payloadOf('commercial-interest-detected', {
          data: { signals: ['price_requested'] },
        }),
      ),
    ).toBe(false)
    expect(
      matchesSystemTrigger(
        { type: 'goal-reached', metric: 'WON_VALUE' },
        payloadOf('goal-reached', { data: { metric: 'WON_COUNT' } }),
      ),
    ).toBe(false)
    expect(
      matchesSystemTrigger(
        { type: 'goal-reached' },
        payloadOf('goal-reached', { data: { metric: 'WON_COUNT' } }),
      ),
    ).toBe(true)
  })

  it('applies the score operator to the payload', () => {
    const config = {
      type: 'lead-score-changed',
      operator: 'crossed-up',
      value: 50,
    } as const
    expect(
      matchesSystemTrigger(
        config,
        payloadOf('lead-score-changed', {
          data: { previousScore: 45, newScore: 55 },
        }),
      ),
    ).toBe(true)
    expect(
      matchesSystemTrigger(
        config,
        payloadOf('lead-score-changed', {
          data: { previousScore: 55, newScore: 60 },
        }),
      ),
    ).toBe(false)
  })
})

describe('scoreChangeMatches()', () => {
  const at =
    (operator: Parameters<typeof scoreChangeMatches>[0]['operator']) =>
    (previous: number, next: number) =>
      scoreChangeMatches({ operator, value: 50 }, { previous, next })

  it('ignores a score that did not move', () => {
    expect(at('changed')(10, 10)).toBe(false)
    expect(at('gte')(60, 60)).toBe(false)
  })

  it('"changed" accepts any move', () => {
    expect(at('changed')(10, 11)).toBe(true)
    expect(at('changed')(11, 10)).toBe(true)
  })

  it('"crossed-up" fires only on the move that reaches the threshold', () => {
    const crossed = at('crossed-up')
    expect(crossed(49, 50)).toBe(true)
    expect(crossed(10, 80)).toBe(true)
    expect(crossed(50, 60)).toBe(false)
    expect(crossed(20, 30)).toBe(false)
    expect(crossed(60, 40)).toBe(false)
  })

  it('"crossed-down" fires only on the move that drops below it', () => {
    const crossed = at('crossed-down')
    expect(crossed(50, 49)).toBe(true)
    expect(crossed(90, 10)).toBe(true)
    expect(crossed(49, 40)).toBe(false)
    expect(crossed(40, 60)).toBe(false)
  })

  it('"gte" and "lte" compare the new score on every move', () => {
    expect(at('gte')(60, 70)).toBe(true)
    expect(at('gte')(40, 49)).toBe(false)
    expect(at('lte')(60, 50)).toBe(true)
    expect(at('lte')(40, 51)).toBe(false)
  })
})

describe('triggerWaitMs()', () => {
  it('converts the wait to milliseconds', () => {
    expect(triggerWaitMs({ waitAmount: 30, waitUnit: 'minutes' })).toBe(
      1_800_000,
    )
    expect(triggerWaitMs({ waitAmount: 2, waitUnit: 'hours' })).toBe(7_200_000)
    expect(triggerWaitMs({ waitAmount: 3, waitUnit: 'days' })).toBe(259_200_000)
  })
})
