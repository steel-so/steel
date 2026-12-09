import { describe, expect, it } from 'vitest'
import { dateOnlyToIso } from '@/src/lib/date-only'

describe('dateOnlyToIso', () => {
  it('keeps the picked calendar day when read back in local time', () => {
    for (const day of [
      '2026-12-15',
      '2026-12-16',
      '2026-01-01',
      '2026-12-31',
    ]) {
      const iso = dateOnlyToIso(day)
      expect(iso).not.toBeNull()
      const back = new Date(iso as string)
      const [y, m, d] = day.split('-').map(Number)
      expect([back.getFullYear(), back.getMonth() + 1, back.getDate()]).toEqual(
        [y, m, d],
      )
    }
  })

  it('anchors at local noon, away from the UTC day boundary', () => {
    const back = new Date(dateOnlyToIso('2026-12-15') as string)
    expect(back.getHours()).toBe(12)
  })

  it('rejects anything that is not YYYY-MM-DD', () => {
    expect(dateOnlyToIso('')).toBeNull()
    expect(dateOnlyToIso('15/12/2026')).toBeNull()
    expect(dateOnlyToIso('2026-12-15T00:00:00Z')).toBeNull()
  })
})
