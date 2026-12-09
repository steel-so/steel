import { describe, expect, it } from 'vitest'
import { CRM_LEAD_STAGES } from '../crm-funnel'
import {
  isDayKey,
  isLeadStage,
  leadCreatedRange,
  leadListSearchParams,
  parseDayKey,
  parseLeadListFilters,
} from '../crm-lead-list-filters'

describe('parseLeadListFilters', () => {
  it('reads every drill-down param from a URLSearchParams', () => {
    const params = new URLSearchParams(
      'stage=PROPOSAL_SENT&ownerId=u1&from=2026-12-01&to=2026-12-31',
    )
    expect(parseLeadListFilters(params)).toEqual({
      stage: 'PROPOSAL_SENT',
      ownerId: 'u1',
      from: '2026-12-01',
      to: '2026-12-31',
    })
  })

  it('reads page searchParams and takes the first of repeated values', () => {
    expect(
      parseLeadListFilters({ stage: ['WON', 'LOST'], ownerId: ' u1 ' }),
    ).toEqual({ stage: 'WON', ownerId: 'u1' })
  })

  it('drops invalid values instead of failing the page', () => {
    expect(
      parseLeadListFilters({
        stage: 'NOPE',
        ownerId: 'x'.repeat(65),
        from: '2026-02-30',
        to: 'tomorrow',
      }),
    ).toEqual({})
  })

  it('accepts all ten funnel stages', () => {
    expect(CRM_LEAD_STAGES).toHaveLength(10)
    for (const stage of CRM_LEAD_STAGES) expect(isLeadStage(stage)).toBe(true)
    expect(isLeadStage('won')).toBe(false)
  })
})

describe('leadCreatedRange', () => {
  it('covers whole America/Sao_Paulo days, both ends inclusive', () => {
    expect(leadCreatedRange({ from: '2026-12-01', to: '2026-12-01' })).toEqual({
      gte: new Date('2026-12-01T03:00:00.000Z'),
      lte: new Date('2026-12-02T02:59:59.999Z'),
    })
  })

  it('leaves an open end open', () => {
    expect(leadCreatedRange({ from: '2026-12-01' })).toEqual({
      gte: new Date('2026-12-01T03:00:00.000Z'),
    })
    expect(leadCreatedRange({})).toEqual({})
  })
})

describe('leadListSearchParams', () => {
  it('serializes only the active filters in a fixed order', () => {
    expect(
      leadListSearchParams({ to: '2026-12-31', stage: 'WON' }).toString(),
    ).toBe('stage=WON&to=2026-12-31')
    expect(leadListSearchParams({}).toString()).toBe('')
  })

  it('recognizes real day keys only', () => {
    expect(isDayKey('2026-12-31')).toBe(true)
    expect(isDayKey('2026-13-01')).toBe(false)
    expect(isDayKey(undefined)).toBe(false)
  })
})

describe('parseDayKey', () => {
  it('parses real days and rejects impossible ones', () => {
    expect(parseDayKey('2026-11-30')?.toISOString()).toBe(
      '2026-11-30T03:00:00.000Z',
    )
    expect(parseDayKey('2026-11-30', true)?.toISOString()).toBe(
      '2026-12-01T02:59:59.999Z',
    )
    expect(parseDayKey('2026-02-30')).toBeNull()
    expect(parseDayKey('30/11/2026')).toBeNull()
    expect(parseDayKey('')).toBeNull()
  })
})
