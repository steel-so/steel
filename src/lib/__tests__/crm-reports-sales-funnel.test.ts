import { describe, expect, it } from 'vitest'
import type { CrmLeadStageValue } from '../crm-funnel'
import {
  computeFunnel,
  type FunnelEvent,
  firstEntryByLead,
  leadFunnelDepth,
} from '../crm-reports/sales-performance/funnel'

let tick = 0
function event(
  leadId: string,
  fromStage: CrmLeadStageValue,
  toStage: CrmLeadStageValue,
  createdAt = new Date(Date.UTC(2026, 11, 1, 10, tick++)),
): FunnelEvent {
  return { leadId, fromStage, toStage, createdAt }
}

const row = (
  result: ReturnType<typeof computeFunnel>,
  stage: CrmLeadStageValue,
) => {
  const found = result.rows.find((item) => item.stage === stage)
  if (!found) throw new Error(`no row for ${stage}`)
  return found
}

describe('leadFunnelDepth', () => {
  it('should fall back to the current stage when there are no events', () => {
    expect(leadFunnelDepth({ id: 'a', stage: 'DEMO_DONE' }, [])).toEqual({
      depth: 4,
      lost: false,
    })
  })

  it('should treat a lost lead without events as having stayed at the start', () => {
    expect(leadFunnelDepth({ id: 'a', stage: 'LOST' }, [])).toEqual({
      depth: 0,
      lost: true,
    })
  })

  it('should take the furthest stage seen, whatever the order of the events', () => {
    const events = [
      event('a', 'NEGOTIATION', 'QUALIFIED'),
      event('a', 'RECEIVED', 'PROPOSAL_SENT'),
      event('a', 'PROPOSAL_SENT', 'NEGOTIATION'),
    ]
    expect(leadFunnelDepth({ id: 'a', stage: 'QUALIFIED' }, events)).toEqual({
      depth: 6,
      lost: false,
    })
  })

  it('should keep where a lost lead got to', () => {
    const events = [
      event('a', 'RECEIVED', 'IN_SERVICE'),
      event('a', 'IN_SERVICE', 'LOST'),
    ]
    expect(leadFunnelDepth({ id: 'a', stage: 'LOST' }, events)).toEqual({
      depth: 2,
      lost: true,
    })
  })

  it('should not call a reopened lead lost', () => {
    const events = [
      event('a', 'RECEIVED', 'LOST'),
      event('a', 'LOST', 'QUALIFIED'),
    ]
    expect(leadFunnelDepth({ id: 'a', stage: 'QUALIFIED' }, events)).toEqual({
      depth: 1,
      lost: false,
    })
  })
})

describe('computeFunnel', () => {
  const leads = [
    { id: 'won', stage: 'WON' as const },
    { id: 'lostAtProposal', stage: 'LOST' as const },
    { id: 'skipper', stage: 'NEGOTIATION' as const },
    { id: 'fresh', stage: 'RECEIVED' as const },
    { id: 'legacy', stage: 'IN_SERVICE' as const },
  ]
  const events = [
    event('won', 'RECEIVED', 'QUALIFIED'),
    event('won', 'QUALIFIED', 'PROPOSAL_SENT'),
    event('won', 'PROPOSAL_SENT', 'WON'),
    event('lostAtProposal', 'RECEIVED', 'PROPOSAL_SENT'),
    event('lostAtProposal', 'PROPOSAL_SENT', 'LOST'),
    event('skipper', 'RECEIVED', 'NEGOTIATION'),
  ]
  const result = computeFunnel(leads, events)

  it('should count the leads that reached each stage or beyond (skips pass through)', () => {
    expect(result.rows.map((item) => [item.stage, item.reached])).toEqual([
      ['RECEIVED', 5],
      ['QUALIFIED', 4],
      ['IN_SERVICE', 4],
      ['DEMO_SCHEDULED', 3],
      ['DEMO_DONE', 3],
      ['PROPOSAL_SENT', 3],
      ['NEGOTIATION', 2],
      ['AWAITING_APPROVAL', 1],
      ['WON', 1],
      ['LOST', 1],
    ])
  })

  it('should give the step-to-step conversion and the drop-off', () => {
    expect(row(result, 'RECEIVED')).toMatchObject({
      nextReached: 4,
      conversion: 0.8,
      dropOff: 1,
      dropOffPct: 0.2,
      reachedPct: 1,
    })
    expect(row(result, 'PROPOSAL_SENT')).toMatchObject({
      nextReached: 2,
      conversion: 0.6667,
      dropOff: 1,
      dropOffPct: 0.3333,
    })
    expect(row(result, 'NEGOTIATION')).toMatchObject({
      conversion: 0.5,
      dropOff: 1,
    })
  })

  it('should have no next stage after the sale and for the lost exit', () => {
    expect(row(result, 'WON')).toMatchObject({
      conversion: null,
      dropOff: null,
      nextReached: null,
    })
    expect(row(result, 'LOST')).toMatchObject({
      reached: 1,
      reachedPct: 0.2,
      conversion: null,
    })
  })

  it('should say where lost leads stopped', () => {
    expect(row(result, 'PROPOSAL_SENT').lostHere).toBe(1)
    expect(row(result, 'RECEIVED').lostHere).toBe(0)
  })

  it('should report the totals and the overall conversion', () => {
    expect(result).toMatchObject({
      total: 5,
      won: 1,
      lost: 1,
      overallConversion: 0.2,
    })
  })

  it('should return null conversions for an empty cohort', () => {
    const empty = computeFunnel([], [])
    expect(empty.total).toBe(0)
    expect(empty.overallConversion).toBeNull()
    expect(row(empty, 'RECEIVED')).toMatchObject({
      reached: 0,
      reachedPct: null,
      conversion: null,
    })
  })
})

describe('firstEntryByLead', () => {
  it('should keep the earliest entry into the stage', () => {
    const early = new Date('2026-12-01T10:00:00Z')
    const late = new Date('2026-12-05T10:00:00Z')
    const first = firstEntryByLead(
      [
        event('a', 'QUALIFIED', 'PROPOSAL_SENT', late),
        event('a', 'QUALIFIED', 'PROPOSAL_SENT', early),
        event('b', 'QUALIFIED', 'NEGOTIATION', early),
      ],
      'PROPOSAL_SENT',
    )

    expect(first.get('a')).toEqual(early)
    expect(first.has('b')).toBe(false)
  })
})
