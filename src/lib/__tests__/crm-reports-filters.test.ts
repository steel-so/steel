import { describe, expect, it } from 'vitest'
import {
  matchPeriodPreset,
  parseDayKey,
  parseReportFilters,
  pickFilterParams,
  resolvePeriodPreset,
  searchParamsToRecord,
  serializeReportFilters,
  toDayKey,
} from '@/src/lib/crm-reports/filters'

// 2026-12-08 15:00 in Sao Paulo
const NOW = new Date('2026-12-08T18:00:00.000Z')

function value<T>(result: { ok: boolean; value?: T; error?: unknown }): T {
  expect(result.ok).toBe(true)
  return result.value as T
}

describe('resolvePeriodPreset', () => {
  it('covers today in local time', () => {
    const { from, to } = resolvePeriodPreset('today', NOW)
    expect(from.toISOString()).toBe('2026-12-08T03:00:00.000Z')
    expect(to.toISOString()).toBe('2026-12-09T02:59:59.999Z')
  })

  it('counts the last 7 and 30 days including today', () => {
    expect(resolvePeriodPreset('7d', NOW).from.toISOString()).toBe(
      '2026-12-02T03:00:00.000Z',
    )
    expect(resolvePeriodPreset('30d', NOW).from.toISOString()).toBe(
      '2026-11-09T03:00:00.000Z',
    )
  })

  it('uses the local day when UTC is already tomorrow', () => {
    const lateNight = new Date('2026-12-09T01:00:00.000Z')
    expect(resolvePeriodPreset('today', lateNight).from.toISOString()).toBe(
      '2026-12-08T03:00:00.000Z',
    )
  })

  it('handles month, last month, quarter and year', () => {
    expect(resolvePeriodPreset('month', NOW).from.toISOString()).toBe(
      '2026-12-01T03:00:00.000Z',
    )
    const last = resolvePeriodPreset('last-month', NOW)
    expect(last.from.toISOString()).toBe('2026-11-01T03:00:00.000Z')
    expect(last.to.toISOString()).toBe('2026-12-01T02:59:59.999Z')
    expect(resolvePeriodPreset('quarter', NOW).from.toISOString()).toBe(
      '2026-10-01T03:00:00.000Z',
    )
    expect(resolvePeriodPreset('year', NOW).from.toISOString()).toBe(
      '2026-01-01T03:00:00.000Z',
    )
  })

  it('wraps last month across the year boundary', () => {
    const january = new Date('2027-01-15T12:00:00.000Z')
    expect(resolvePeriodPreset('last-month', january).from.toISOString()).toBe(
      '2026-12-01T03:00:00.000Z',
    )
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

  it('round-trips with toDayKey', () => {
    expect(toDayKey(parseDayKey('2026-03-01') as Date)).toBe('2026-03-01')
  })
})

describe('parseReportFilters', () => {
  it('defaults to the last 30 days', () => {
    const filters = value(parseReportFilters({}, NOW))
    expect(filters.from.toISOString()).toBe('2026-11-09T03:00:00.000Z')
    expect(filters.to.toISOString()).toBe('2026-12-09T02:59:59.999Z')
  })

  it('accepts a preset', () => {
    const filters = value(parseReportFilters({ period: 'month' }, NOW))
    expect(filters.from.toISOString()).toBe('2026-12-01T03:00:00.000Z')
  })

  it('prefers explicit dates over the preset', () => {
    const filters = value(
      parseReportFilters(
        { period: '7d', from: '2026-10-01', to: '2026-10-31' },
        NOW,
      ),
    )
    expect(filters.from.toISOString()).toBe('2026-10-01T03:00:00.000Z')
    expect(filters.to.toISOString()).toBe('2026-11-01T02:59:59.999Z')
  })

  it('rejects an unknown preset, bad dates and inverted ranges', () => {
    expect(parseReportFilters({ period: 'forever' }, NOW).ok).toBe(false)
    expect(parseReportFilters({ from: '2026-10-01' }, NOW).ok).toBe(false)
    expect(
      parseReportFilters({ from: '2026-12-02', to: '2026-12-01' }, NOW).ok,
    ).toBe(false)
    expect(
      parseReportFilters({ from: '2010-01-01', to: '2026-12-01' }, NOW).ok,
    ).toBe(false)
  })

  it('parses comma-separated lists, deduplicates and trims', () => {
    const filters = value(
      parseReportFilters(
        {
          campaignIds: 'a, b,a',
          channels: 'EMAIL,WHATSAPP',
          temperatures: 'HOT',
          customerStatus: 'ACTIVE',
          origins: 'WhatsApp,Indicação',
          states: 'SP,RJ',
        },
        NOW,
      ),
    )
    expect(filters.campaignIds).toEqual(['a', 'b'])
    expect(filters.channels).toEqual(['EMAIL', 'WHATSAPP'])
    expect(filters.temperatures).toEqual(['HOT'])
    expect(filters.customerStatus).toEqual(['ACTIVE'])
    expect(filters.origins).toEqual(['WhatsApp', 'Indicação'])
    expect(filters.states).toEqual(['SP', 'RJ'])
    expect(filters.userIds).toBeUndefined()
  })

  it('ignores blank lists and rejects values outside the enums', () => {
    const filters = value(parseReportFilters({ campaignIds: ' , ' }, NOW))
    expect(filters.campaignIds).toBeUndefined()
    expect(parseReportFilters({ channels: 'SMS' }, NOW).ok).toBe(false)
    expect(parseReportFilters({ temperatures: 'QUALIFIED' }, NOW).ok).toBe(
      false,
    )
    expect(parseReportFilters({ origins: 'Outdoor' }, NOW).ok).toBe(false)
  })

  it('caps the list size', () => {
    const many = Array.from({ length: 51 }, (_, i) => `c${i}`).join(',')
    expect(parseReportFilters({ campaignIds: many }, NOW).ok).toBe(false)
  })
})

describe('serialization', () => {
  it('round-trips explicit filters', () => {
    const original = value(
      parseReportFilters(
        {
          from: '2026-10-01',
          to: '2026-10-31',
          segments: 'Varejo',
          teamIds: 't1,t2',
        },
        NOW,
      ),
    )
    const record = serializeReportFilters(original)
    expect(record).toEqual({
      from: '2026-10-01',
      to: '2026-10-31',
      segments: 'Varejo',
      teamIds: 't1,t2',
    })
    expect(value(parseReportFilters(record, NOW))).toEqual(original)
  })

  it('reads a query string and keeps only filter keys', () => {
    const record = searchParamsToRecord(
      new URLSearchParams('period=7d&format=csv&states=SP&states=RJ'),
    )
    expect(record).toEqual({ period: '7d', format: 'csv', states: 'SP' })
    expect(pickFilterParams(record)).toEqual({ period: '7d', states: 'SP' })
  })

  it('matches the preset a range came from', () => {
    const { from, to } = resolvePeriodPreset('7d', NOW)
    expect(matchPeriodPreset(from, to, NOW)).toBe('7d')
    expect(matchPeriodPreset(from, new Date(to.getTime() - 1), NOW)).toBeNull()
  })
})
