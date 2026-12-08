import { describe, expect, it } from 'vitest'
import {
  crmNotificationDayKey,
  crmNotificationDayStart,
  decideDelivery,
  dedupeWindowKey,
  digestCopy,
  isValidClock,
  parseClock,
  quietHoursEndsAt,
} from '../crm-notification-policy'

// America/Sao_Paulo is UTC-3 all year (no DST since 2019).
const at = (iso: string) => new Date(`${iso}-03:00`)

describe('parseClock', () => {
  it('should read HH:mm and reject anything else', () => {
    expect(parseClock('00:00')).toBe(0)
    expect(parseClock('07:30')).toBe(450)
    expect(parseClock('23:59')).toBe(1439)
    expect(parseClock('24:00')).toBeNull()
    expect(parseClock('7:30')).toBeNull()
    expect(parseClock('12:60')).toBeNull()
    expect(parseClock(null)).toBeNull()
    expect(isValidClock('22:00')).toBe(true)
    expect(isValidClock('abc')).toBe(false)
  })
})

describe('day boundaries', () => {
  it('should key the day in Sao Paulo, not UTC', () => {
    // 01:30 UTC of the 9th is still the 8th at 22:30 in Sao Paulo.
    expect(crmNotificationDayKey(new Date('2026-12-09T01:30:00Z'))).toBe(
      '2026-12-08',
    )
    expect(crmNotificationDayKey(new Date('2026-12-09T03:00:00Z'))).toBe(
      '2026-12-09',
    )
  })

  it('should start the day at the last local midnight', () => {
    const start = crmNotificationDayStart(at('2026-12-08T15:42:10'))
    expect(start.toISOString()).toBe('2026-12-08T03:00:00.000Z')
  })
})

describe('quietHoursEndsAt', () => {
  it('should be null when the quiet hours are off or incomplete', () => {
    const now = at('2026-12-08T23:00:00')
    expect(quietHoursEndsAt(now, null, null)).toBeNull()
    expect(quietHoursEndsAt(now, '22:00', null)).toBeNull()
    expect(quietHoursEndsAt(now, '22:00', '22:00')).toBeNull()
    expect(quietHoursEndsAt(now, 'xx', '07:00')).toBeNull()
  })

  it('should delay to the next end when the window crosses midnight', () => {
    const lateNight = quietHoursEndsAt(
      at('2026-12-08T23:30:00'),
      '22:00',
      '07:00',
    )
    expect(lateNight?.toISOString()).toBe('2026-12-09T10:00:00.000Z')

    const earlyMorning = quietHoursEndsAt(
      at('2026-12-09T03:10:00'),
      '22:00',
      '07:00',
    )
    expect(earlyMorning?.toISOString()).toBe('2026-12-09T10:00:00.000Z')
  })

  it('should be null outside the window', () => {
    expect(
      quietHoursEndsAt(at('2026-12-08T12:00:00'), '22:00', '07:00'),
    ).toBeNull()
    // The end instant itself is already outside.
    expect(
      quietHoursEndsAt(at('2026-12-08T07:00:00'), '22:00', '07:00'),
    ).toBeNull()
  })

  it('should support a window inside the same day', () => {
    const until = quietHoursEndsAt(at('2026-12-08T12:30:00'), '12:00', '14:00')
    expect(until?.toISOString()).toBe('2026-12-08T17:00:00.000Z')
    expect(
      quietHoursEndsAt(at('2026-12-08T15:00:00'), '12:00', '14:00'),
    ).toBeNull()
  })
})

describe('dedupeWindowKey', () => {
  it('should be stable forever for the once window', () => {
    const a = dedupeWindowKey('once', new Date('2026-12-01T00:00:00Z'))
    const b = dedupeWindowKey('once', new Date('2027-06-01T00:00:00Z'))
    expect(a).toBe(b)
  })

  it('should share a key inside one bucket and change across buckets', () => {
    const window = { ms: 60 * 60 * 1000 }
    const a = dedupeWindowKey(window, new Date('2026-12-08T10:05:00Z'))
    const b = dedupeWindowKey(window, new Date('2026-12-08T10:55:00Z'))
    const c = dedupeWindowKey(window, new Date('2026-12-08T11:01:00Z'))
    expect(a).toBe(b)
    expect(a).not.toBe(c)
  })

  it('should append the suffix', () => {
    expect(dedupeWindowKey('once', new Date(), 'NO_ANSWER')).toBe(
      'once:NO_ANSWER',
    )
  })
})

describe('decideDelivery', () => {
  const base = {
    now: at('2026-12-08T23:30:00'),
    urgent: false,
    quietStart: '22:00',
    quietEnd: '07:00',
    deliveredToday: 0,
    dailyCap: 50,
  }

  it('should defer a regular notice during the quiet hours', () => {
    const decision = decideDelivery(base)
    expect(decision).toEqual({
      action: 'defer',
      deliverAt: new Date('2026-12-09T10:00:00.000Z'),
    })
  })

  it('should deliver an urgent notice during the quiet hours', () => {
    expect(decideDelivery({ ...base, urgent: true })).toEqual({
      action: 'deliver',
    })
  })

  it('should deliver below the cap and digest at or over it', () => {
    const day = { ...base, now: at('2026-12-08T12:00:00') }
    expect(decideDelivery({ ...day, deliveredToday: 49 })).toEqual({
      action: 'deliver',
    })
    expect(decideDelivery({ ...day, deliveredToday: 50 })).toEqual({
      action: 'digest',
    })
    expect(decideDelivery({ ...day, deliveredToday: 80 })).toEqual({
      action: 'digest',
    })
  })

  it('should defer before checking the cap', () => {
    expect(decideDelivery({ ...base, deliveredToday: 99 }).action).toBe('defer')
  })
})

describe('digestCopy', () => {
  it('should pluralize the count', () => {
    expect(digestCopy(1).title).toBe('1 aviso do CRM agrupado hoje')
    expect(digestCopy(7).title).toBe('7 avisos do CRM agrupados hoje')
  })
})
