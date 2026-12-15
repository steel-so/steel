import { describe, expect, it } from 'vitest'
import { localDayKey } from '../local-day'

describe('localDayKey', () => {
  it('should keep 23:59 BRT on the same day', () => {
    expect(
      localDayKey(new Date('2026-12-15T02:59:00Z'), 'America/Sao_Paulo'),
    ).toBe('2026-12-14')
  })

  it('should keep 21:10 BRT (00:10 UTC next day) on the local day', () => {
    expect(
      localDayKey(new Date('2026-12-15T00:10:00Z'), 'America/Sao_Paulo'),
    ).toBe('2026-12-14')
  })

  it('should change the day at local midnight', () => {
    expect(
      localDayKey(new Date('2026-12-15T03:00:00Z'), 'America/Sao_Paulo'),
    ).toBe('2026-12-15')
  })

  it('should default to Sao Paulo without a zone or with an invalid one', () => {
    const at = new Date('2026-12-15T00:10:00Z')
    expect(localDayKey(at, null)).toBe('2026-12-14')
    expect(localDayKey(at, 'Not/AZone')).toBe('2026-12-14')
  })

  it('should read another zone', () => {
    expect(localDayKey(new Date('2026-12-15T00:10:00Z'), 'Europe/Warsaw')).toBe(
      '2026-12-15',
    )
  })
})
