import { describe, expect, it } from 'vitest'
import {
  closedPeriods,
  goalPeriodAt,
  periodContaining,
  periodLabel,
  previousPeriod,
} from '@/src/lib/crm-goals/period'

const iso = (date: Date) => date.toISOString()

describe('periodContaining()', () => {
  it('uses the São Paulo day, not the UTC one', () => {
    // 02:00Z of the 1st is still the 31st in São Paulo.
    const period = periodContaining('MONTHLY', new Date('2026-11-01T02:00:00Z'))
    expect(iso(period.start)).toBe('2026-10-01T03:00:00.000Z')
    expect(iso(period.end)).toBe('2026-11-01T03:00:00.000Z')
  })

  it('covers one civil day', () => {
    const period = periodContaining('DAILY', new Date('2026-12-08T14:00:00Z'))
    expect(iso(period.start)).toBe('2026-12-08T03:00:00.000Z')
    expect(iso(period.end)).toBe('2026-12-09T03:00:00.000Z')
  })

  it('starts weeks on Monday and treats Sunday as the last day', () => {
    // 2026-12-06 is a Sunday.
    const sunday = periodContaining('WEEKLY', new Date('2026-12-06T15:00:00Z'))
    expect(iso(sunday.start)).toBe('2026-11-30T03:00:00.000Z')
    expect(iso(sunday.end)).toBe('2026-12-07T03:00:00.000Z')
    const monday = periodContaining('WEEKLY', new Date('2026-12-07T03:00:00Z'))
    expect(iso(monday.start)).toBe('2026-12-07T03:00:00.000Z')
  })

  it('crosses the year on the last week of December', () => {
    const period = periodContaining('WEEKLY', new Date('2026-12-31T15:00:00Z'))
    expect(iso(period.start)).toBe('2026-12-28T03:00:00.000Z')
    expect(iso(period.end)).toBe('2027-01-04T03:00:00.000Z')
  })

  it('finds the quarter and the year', () => {
    const quarter = periodContaining(
      'QUARTERLY',
      new Date('2026-11-15T12:00:00Z'),
    )
    expect(iso(quarter.start)).toBe('2026-10-01T03:00:00.000Z')
    expect(iso(quarter.end)).toBe('2027-01-01T03:00:00.000Z')
    const year = periodContaining('YEARLY', new Date('2026-06-15T12:00:00Z'))
    expect(iso(year.start)).toBe('2026-01-01T03:00:00.000Z')
    expect(iso(year.end)).toBe('2027-01-01T03:00:00.000Z')
  })
})

describe('goalPeriodAt()', () => {
  it('prefers the custom range', () => {
    const start = new Date('2026-03-01T03:00:00Z')
    const end = new Date('2026-03-15T03:00:00Z')
    const period = goalPeriodAt(
      { periodicity: 'MONTHLY', customStartsAt: start, customEndsAt: end },
      new Date('2026-12-01T00:00:00Z'),
    )
    expect(period).toEqual({ start, end })
  })

  it('falls back to the periodicity', () => {
    const period = goalPeriodAt(
      { periodicity: 'DAILY' },
      new Date('2026-12-08T14:00:00Z'),
    )
    expect(iso(period.start)).toBe('2026-12-08T03:00:00.000Z')
  })
})

describe('previousPeriod() and closedPeriods()', () => {
  it('walks back across a month boundary', () => {
    const current = periodContaining(
      'MONTHLY',
      new Date('2026-01-10T12:00:00Z'),
    )
    const previous = previousPeriod('MONTHLY', current)
    expect(iso(previous.start)).toBe('2025-12-01T03:00:00.000Z')
    expect(iso(previous.end)).toBe('2026-01-01T03:00:00.000Z')
  })

  it('lists closed periods newest first, down to the creation date', () => {
    const periods = closedPeriods(
      { periodicity: 'DAILY' },
      new Date('2026-12-08T14:00:00Z'),
      new Date('2026-12-05T15:00:00Z'),
    )
    expect(periods.map((p) => iso(p.start))).toEqual([
      '2026-12-07T03:00:00.000Z',
      '2026-12-06T03:00:00.000Z',
      '2026-12-05T03:00:00.000Z',
    ])
  })

  it('honours the limit', () => {
    const periods = closedPeriods(
      { periodicity: 'DAILY' },
      new Date('2026-12-08T14:00:00Z'),
      new Date('2020-01-01T00:00:00Z'),
      2,
    )
    expect(periods).toHaveLength(2)
  })

  it('closes a custom range only after it ends', () => {
    const goal = {
      periodicity: 'MONTHLY' as const,
      customStartsAt: new Date('2026-11-01T03:00:00Z'),
      customEndsAt: new Date('2026-12-01T03:00:00Z'),
    }
    const created = new Date('2026-10-01T00:00:00Z')
    expect(
      closedPeriods(goal, new Date('2026-11-20T00:00:00Z'), created),
    ).toEqual([])
    expect(
      closedPeriods(goal, new Date('2026-12-01T03:00:00Z'), created),
    ).toEqual([{ start: goal.customStartsAt, end: goal.customEndsAt }])
  })
})

describe('periodLabel()', () => {
  it('labels each periodicity in pt-BR', () => {
    const at = new Date('2026-11-18T12:00:00Z')
    const label = (p: Parameters<typeof periodLabel>[0]) =>
      periodLabel(p, periodContaining(p, at))
    expect(label('DAILY')).toBe('18/11/2026')
    expect(label('WEEKLY')).toBe('Semana de 16/11')
    expect(label('MONTHLY')).toBe('11/2026')
    expect(label('QUARTERLY')).toBe('T4/2026')
    expect(label('YEARLY')).toBe('2026')
  })
})
