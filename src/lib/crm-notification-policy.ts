import { Cron } from 'croner'
import type { CrmDedupeWindow } from './crm-notification-catalog'

/**
 * Pure delivery rules of the CRM notifications: dedupe window, quiet hours,
 * day boundaries and the daily cap. The service reads the settings and the
 * counters, these functions only decide.
 */

export const CRM_NOTIFICATION_TIMEZONE = 'America/Sao_Paulo'

const HM_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/

/** Minutes after midnight of an `HH:mm` string, or `null` when malformed. */
export function parseClock(value: string | null | undefined): number | null {
  if (!value) return null
  const match = HM_PATTERN.exec(value)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

export function isValidClock(value: string): boolean {
  return parseClock(value) !== null
}

interface LocalClock {
  hour: number
  minute: number
  second: number
  /** `YYYY-MM-DD` in the zone. */
  day: string
}

function localClock(now: Date, timeZone: string): LocalClock {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? '00'
  return {
    hour: Number(get('hour')),
    minute: Number(get('minute')),
    second: Number(get('second')),
    day: `${get('year')}-${get('month')}-${get('day')}`,
  }
}

/** `YYYY-MM-DD` of `now` in São Paulo. */
export function crmNotificationDayKey(
  now: Date,
  timeZone: string = CRM_NOTIFICATION_TIMEZONE,
): string {
  return localClock(now, timeZone).day
}

/** Instant of the last local midnight (the daily cap resets there). */
export function crmNotificationDayStart(
  now: Date,
  timeZone: string = CRM_NOTIFICATION_TIMEZONE,
): Date {
  const { hour, minute, second } = localClock(now, timeZone)
  const elapsed =
    ((hour * 60 + minute) * 60 + second) * 1000 + now.getMilliseconds()
  return new Date(now.getTime() - elapsed)
}

/**
 * When the quiet hours end, or `null` when `now` is outside them (or they are
 * off). A window that crosses midnight (22:00 to 07:00) is supported; equal
 * start and end mean "off".
 */
export function quietHoursEndsAt(
  now: Date,
  start: string | null | undefined,
  end: string | null | undefined,
  timeZone: string = CRM_NOTIFICATION_TIMEZONE,
): Date | null {
  const startMinutes = parseClock(start)
  const endMinutes = parseClock(end)
  if (startMinutes === null || endMinutes === null) return null
  if (startMinutes === endMinutes) return null

  const clock = localClock(now, timeZone)
  const current = clock.hour * 60 + clock.minute
  const inside =
    startMinutes < endMinutes
      ? current >= startMinutes && current < endMinutes
      : current >= startMinutes || current < endMinutes
  if (!inside) return null

  const hour = Math.floor(endMinutes / 60)
  const minute = endMinutes % 60
  return new Cron(`${minute} ${hour} * * *`, { timezone: timeZone }).nextRun(
    now,
  )
}

/**
 * Time bucket of the dedupe window, plus an optional discriminator. Two
 * notices of the same (kind, entity, recipient) share a key, and so are
 * deduped, only inside the same bucket.
 */
export function dedupeWindowKey(
  window: CrmDedupeWindow,
  now: Date,
  suffix?: string,
): string {
  const bucket =
    window === 'once' ? 'once' : String(Math.floor(now.getTime() / window.ms))
  return suffix ? `${bucket}:${suffix}` : bucket
}

export type CrmDeliveryDecision =
  | { action: 'deliver' }
  | { action: 'defer'; deliverAt: Date }
  | { action: 'digest' }

/**
 * Quiet hours come first (urgent kinds skip them); then the daily cap, past
 * which the notice joins the day's digest instead of being delivered.
 */
export function decideDelivery(input: {
  now: Date
  urgent: boolean
  quietStart?: string | null
  quietEnd?: string | null
  deliveredToday: number
  dailyCap: number
}): CrmDeliveryDecision {
  if (!input.urgent) {
    const until = quietHoursEndsAt(input.now, input.quietStart, input.quietEnd)
    if (until) return { action: 'defer', deliverAt: until }
  }
  if (input.deliveredToday >= input.dailyCap) return { action: 'digest' }
  return { action: 'deliver' }
}

/** Day digest copy: how many notices were grouped. */
export function digestCopy(count: number): { title: string; body: string } {
  const noun = count === 1 ? 'aviso do CRM agrupado' : 'avisos do CRM agrupados'
  return {
    title: `${count} ${noun} hoje`,
    body: 'Você passou do limite diário de avisos do CRM, então os próximos foram reunidos aqui. Abra o CRM para ver o que mudou.',
  }
}
