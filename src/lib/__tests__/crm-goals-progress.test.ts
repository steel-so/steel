import { describe, expect, it } from 'vitest'
import {
  computeProgress,
  formatTimeRemaining,
  percentOf,
} from '@/src/lib/crm-goals/progress'

const period = {
  start: new Date('2026-12-07T03:00:00Z'),
  end: new Date('2026-12-14T03:00:00Z'),
}

describe('percentOf()', () => {
  it('rounds and treats a zero target as 0', () => {
    expect(percentOf(1, 3)).toBe(33)
    expect(percentOf(5, 0)).toBe(0)
    expect(percentOf(15, 10)).toBe(150)
  })
})

describe('computeProgress()', () => {
  it('computes remaining, time left and pace', () => {
    const progress = computeProgress({
      target: 10,
      achieved: 4,
      period,
      now: new Date('2026-12-10T15:00:00Z'),
    })
    expect(progress.pct).toBe(40)
    expect(progress.remaining).toBe(6)
    expect(progress.daysRemaining).toBe(3)
    expect(progress.hoursRemaining).toBe(12)
    expect(progress.elapsedPct).toBe(50)
    expect(progress.pace).toBe('ON_TRACK')
  })

  it('flags behind and ahead', () => {
    const base = { target: 10, period, now: new Date('2026-12-11T03:00:00Z') }
    expect(computeProgress({ ...base, achieved: 1 }).pace).toBe('BEHIND')
    expect(computeProgress({ ...base, achieved: 8 }).pace).toBe('AHEAD')
  })

  it('is DONE at 100% and never has negative remaining', () => {
    const progress = computeProgress({
      target: 10,
      achieved: 12,
      period,
      now: new Date('2026-12-08T00:00:00Z'),
    })
    expect(progress.pace).toBe('DONE')
    expect(progress.remaining).toBe(0)
    expect(progress.pct).toBe(120)
  })

  it('handles periods that have not started or already ended', () => {
    expect(
      computeProgress({
        target: 10,
        achieved: 0,
        period,
        now: new Date('2026-12-01T00:00:00Z'),
      }).pace,
    ).toBe('NOT_STARTED')
    const ended = computeProgress({
      target: 10,
      achieved: 3,
      period,
      now: new Date('2026-12-20T00:00:00Z'),
    })
    expect(ended.pace).toBe('ENDED')
    expect(ended.msRemaining).toBe(0)
    expect(ended.elapsedPct).toBe(100)
  })
})

describe('formatTimeRemaining()', () => {
  const hour = 60 * 60 * 1000
  it('speaks days, hours and the last hour', () => {
    expect(formatTimeRemaining(0)).toBe('Encerrada')
    expect(formatTimeRemaining(30 * 60 * 1000)).toBe('menos de 1 hora')
    expect(formatTimeRemaining(hour)).toBe('1 hora')
    expect(formatTimeRemaining(5 * hour)).toBe('5 horas')
    expect(formatTimeRemaining(24 * hour)).toBe('1 dia')
    expect(formatTimeRemaining(72 * hour)).toBe('3 dias')
  })
})
