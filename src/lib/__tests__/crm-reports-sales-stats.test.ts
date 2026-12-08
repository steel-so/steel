import { describe, expect, it } from 'vitest'
import {
  annualize,
  monthKeysBetween,
  monthLabel,
  monthlyEquivalent,
} from '../crm-reports/sales-performance/revenue'
import {
  mean,
  ratio,
  round,
  secondsBetween,
  summarize,
} from '../crm-reports/sales-performance/stats'

describe('summarize', () => {
  it('should return null without usable values', () => {
    expect(summarize([])).toBeNull()
    expect(summarize([-5, Number.NaN, Number.POSITIVE_INFINITY])).toBeNull()
  })

  it('should give the mean and the median of an odd list', () => {
    expect(summarize([10, 20, 90])).toEqual({ mean: 40, median: 20, count: 3 })
  })

  it('should average the middle pair for an even list', () => {
    expect(summarize([10, 20, 30, 100])).toEqual({
      mean: 40,
      median: 25,
      count: 4,
    })
  })

  it('should drop negative values caused by imported timestamps', () => {
    expect(summarize([-100, 60, 120])).toEqual({
      mean: 90,
      median: 90,
      count: 2,
    })
  })

  it('should keep zero as a valid duration', () => {
    expect(summarize([0])).toEqual({ mean: 0, median: 0, count: 1 })
  })
})

describe('ratio, mean, round and secondsBetween', () => {
  it('should return null for a ratio without a whole', () => {
    expect(ratio(3, 0)).toBeNull()
  })

  it('should keep the ratio between 0 and 1 with four decimals', () => {
    expect(ratio(1, 3)).toBe(0.3333)
    expect(ratio(2, 2)).toBe(1)
    expect(ratio(1, 4)).toBe(0.25)
  })

  it('should average and round', () => {
    expect(mean([])).toBeNull()
    expect(mean([1, 2])).toBe(1.5)
    expect(round(1.005 * 100, 0)).toBe(100)
  })

  it('should measure whole seconds', () => {
    expect(
      secondsBetween(
        new Date('2026-12-01T10:00:00Z'),
        new Date('2026-12-01T10:01:30.400Z'),
      ),
    ).toBe(90)
  })
})

describe('MRR normalization', () => {
  it('should count monthly items whole', () => {
    expect(monthlyEquivalent('MONTHLY', 500)).toBe(500)
  })

  it('should divide yearly items by twelve', () => {
    expect(monthlyEquivalent('YEARLY', 1200)).toBe(100)
    expect(monthlyEquivalent('YEARLY', 1000)).toBe(83.33)
  })

  it('should ignore one-time, missing and non-positive amounts', () => {
    expect(monthlyEquivalent('ONE_TIME', 900)).toBe(0)
    expect(monthlyEquivalent(null, 900)).toBe(0)
    expect(monthlyEquivalent(undefined, 900)).toBe(0)
    expect(monthlyEquivalent('MONTHLY', 0)).toBe(0)
    expect(monthlyEquivalent('MONTHLY', -10)).toBe(0)
    expect(monthlyEquivalent('MONTHLY', Number.NaN)).toBe(0)
  })

  it('should turn MRR into ARR by twelve', () => {
    expect(annualize(100)).toBe(1200)
    expect(annualize(83.33)).toBe(999.96)
  })
})

describe('month keys', () => {
  it('should list every month of the window in São Paulo time', () => {
    expect(
      monthKeysBetween(
        new Date('2026-10-15T12:00:00Z'),
        new Date('2027-01-10T12:00:00Z'),
        'America/Sao_Paulo',
      ),
    ).toEqual(['2026-10', '2026-11', '2026-12', '2027-01'])
  })

  it('should treat the end as exclusive', () => {
    expect(
      monthKeysBetween(
        new Date('2026-11-01T03:00:00Z'),
        new Date('2026-12-01T03:00:00Z'),
        'America/Sao_Paulo',
      ),
    ).toEqual(['2026-11'])
  })

  it('should format a month label', () => {
    expect(monthLabel('2026-03')).toBe('03/2026')
  })
})
