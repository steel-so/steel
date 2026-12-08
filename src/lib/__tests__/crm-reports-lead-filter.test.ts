import { describe, expect, it } from 'vitest'
import {
  hasLeadFilters,
  type LeadFacts,
  leadMatches,
} from '@/src/lib/crm-reports/campaigns/lead-filter'
import type { ReportFilters } from '@/src/lib/crm-reports/types'

const base: ReportFilters = {
  from: new Date('2026-11-01T03:00:00.000Z'),
  to: new Date('2026-11-30T20:00:00.000Z'),
}

const lead: LeadFacts = {
  id: 'l1',
  temperature: 'HOT',
  stage: 'QUALIFIED',
  source: 'WhatsApp',
  segment: 'Varejo',
  state: 'sp',
  ownerId: 'u1',
}

const context = {
  teamMemberIds: new Set(['u1', 'u2']),
  customerStatusByLead: new Map([['l1', ['ACTIVE']]]),
}

const matches = (filters: Partial<ReportFilters>, facts = lead) =>
  leadMatches(facts, { ...base, ...filters }, context)

describe('hasLeadFilters', () => {
  it('ignores campaign-level filters', () => {
    expect(hasLeadFilters(base)).toBe(false)
    expect(
      hasLeadFilters({ ...base, campaignIds: ['c1'], channels: ['EMAIL'] }),
    ).toBe(false)
    expect(hasLeadFilters({ ...base, productIds: ['p1'], origins: [] })).toBe(
      false,
    )
  })

  it('detects each contact-level filter', () => {
    for (const key of [
      'origins',
      'segments',
      'stages',
      'temperatures',
      'states',
      'userIds',
      'teamIds',
      'customerStatus',
    ] as const) {
      expect(hasLeadFilters({ ...base, [key]: ['x'] } as ReportFilters)).toBe(
        true,
      )
    }
  })
})

describe('leadMatches', () => {
  it('passes with no filters', () => {
    expect(matches({})).toBe(true)
  })

  it('filters by origin, normalizing legacy source text', () => {
    expect(matches({ origins: ['WhatsApp'] })).toBe(true)
    expect(matches({ origins: ['Instagram'] })).toBe(false)
    expect(
      matches({ origins: ['Formulário do site'] }, { ...lead, source: 'site' }),
    ).toBe(true)
    expect(matches({ origins: ['WhatsApp'] }, { ...lead, source: null })).toBe(
      false,
    )
  })

  it('filters by segment ignoring case and accents', () => {
    expect(matches({ segments: ['varejo'] })).toBe(true)
    expect(matches({ segments: ['Indústria'] })).toBe(false)
    expect(matches({ segments: ['Varejo'] }, { ...lead, segment: null })).toBe(
      false,
    )
  })

  it('filters by stage and temperature', () => {
    expect(matches({ stages: ['QUALIFIED', 'WON'] })).toBe(true)
    expect(matches({ stages: ['RECEIVED'] })).toBe(false)
    expect(matches({ temperatures: ['HOT'] })).toBe(true)
    expect(matches({ temperatures: ['COLD', 'WARM'] })).toBe(false)
  })

  it('never matches the qualified bucket through the hot/warm/cold filter', () => {
    expect(
      matches({ temperatures: ['HOT'] }, { ...lead, temperature: 'QUALIFIED' }),
    ).toBe(false)
  })

  it('filters by state ignoring case', () => {
    expect(matches({ states: ['SP'] })).toBe(true)
    expect(matches({ states: ['RJ'] })).toBe(false)
    expect(matches({ states: ['SP'] }, { ...lead, state: null })).toBe(false)
  })

  it('filters by owner and team', () => {
    expect(matches({ userIds: ['u1'] })).toBe(true)
    expect(matches({ userIds: ['u9'] })).toBe(false)
    expect(matches({ userIds: ['u1'] }, { ...lead, ownerId: null })).toBe(false)
    expect(matches({ teamIds: ['t1'] })).toBe(true)
    expect(matches({ teamIds: ['t1'] }, { ...lead, ownerId: 'u9' })).toBe(false)
  })

  it('filters by the status of the customers the lead became', () => {
    expect(matches({ customerStatus: ['ACTIVE'] })).toBe(true)
    expect(matches({ customerStatus: ['INACTIVE'] })).toBe(false)
    expect(matches({ customerStatus: ['ACTIVE'] }, { ...lead, id: 'l2' })).toBe(
      false,
    )
  })

  it('requires every filter to hold', () => {
    expect(
      matches({ temperatures: ['HOT'], states: ['SP'], userIds: ['u1'] }),
    ).toBe(true)
    expect(
      matches({ temperatures: ['HOT'], states: ['RJ'], userIds: ['u1'] }),
    ).toBe(false)
  })
})
