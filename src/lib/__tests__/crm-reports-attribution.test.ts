import { describe, expect, it } from 'vitest'
import {
  ATTRIBUTION_WINDOW_DAYS,
  attributeEvent,
  firstTouches,
  inAttributionWindow,
  subjectKey,
  type Touch,
} from '@/src/lib/crm-reports/campaigns/attribution'

const day = (n: number) => new Date(Date.UTC(2026, 10, 1 + n, 12))
const touch = (campaignId: string, subject: string, at: Date): Touch => ({
  campaignId,
  subject,
  at,
})

describe('subjectKey', () => {
  const personToLead = new Map([['p1', 'l1']])

  it('prefers the lead', () => {
    expect(subjectKey('l9', 'p1', personToLead)).toBe('lead:l9')
  })

  it('merges a converted person into the lead it came from', () => {
    expect(subjectKey(null, 'p1', personToLead)).toBe('lead:l1')
  })

  it('keeps a person that was never a lead', () => {
    expect(subjectKey(null, 'p2', personToLead)).toBe('person:p2')
  })

  it('returns null for a row that identifies nobody', () => {
    expect(subjectKey(null, null, personToLead)).toBeNull()
    expect(subjectKey(undefined, undefined, personToLead)).toBeNull()
  })
})

describe('firstTouches', () => {
  it('gives the contact to the campaign that reached it first', () => {
    const first = firstTouches([
      touch('B', 'lead:1', day(5)),
      touch('A', 'lead:1', day(2)),
      touch('B', 'lead:2', day(5)),
    ])
    expect(first.get('lead:1')?.campaignId).toBe('A')
    expect(first.get('lead:2')?.campaignId).toBe('B')
  })

  it('does not depend on the order of the touches', () => {
    const touches = [
      touch('A', 'lead:1', day(2)),
      touch('B', 'lead:1', day(5)),
      touch('C', 'lead:1', day(9)),
    ]
    expect(firstTouches(touches).get('lead:1')?.campaignId).toBe('A')
    expect(firstTouches([...touches].reverse()).get('lead:1')?.campaignId).toBe(
      'A',
    )
  })

  it('breaks a tie with the lowest campaign id', () => {
    const first = firstTouches([
      touch('B', 'lead:1', day(2)),
      touch('A', 'lead:1', day(2)),
    ])
    expect(first.get('lead:1')?.campaignId).toBe('A')
  })
})

describe('inAttributionWindow', () => {
  it('accepts the touch moment and the last instant of the window', () => {
    const at = day(0)
    expect(inAttributionWindow(at, at)).toBe(true)
    const edge = new Date(at.getTime() + ATTRIBUTION_WINDOW_DAYS * 86_400_000)
    expect(inAttributionWindow(at, edge)).toBe(true)
  })

  it('rejects events before the touch and after the window', () => {
    const at = day(10)
    expect(inAttributionWindow(at, new Date(at.getTime() - 1))).toBe(false)
    const late = new Date(
      at.getTime() + ATTRIBUTION_WINDOW_DAYS * 86_400_000 + 1,
    )
    expect(inAttributionWindow(at, late)).toBe(false)
    expect(inAttributionWindow(at, null)).toBe(false)
  })

  it('honours a custom window', () => {
    expect(inAttributionWindow(day(0), day(8), 7)).toBe(false)
    expect(inAttributionWindow(day(0), day(7), 7)).toBe(true)
  })
})

describe('attributeEvent', () => {
  const first = firstTouches([touch('A', 'lead:1', day(0))])

  it('credits the first-touch campaign inside the window', () => {
    expect(attributeEvent('lead:1', day(30), first)).toBe('A')
  })

  it('credits nobody outside the window, without a touch or a subject', () => {
    expect(attributeEvent('lead:1', day(200), first)).toBeNull()
    expect(attributeEvent('lead:9', day(30), first)).toBeNull()
    expect(attributeEvent(null, day(30), first)).toBeNull()
    expect(attributeEvent('lead:1', null, first)).toBeNull()
  })
})
