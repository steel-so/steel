import { localDayKey } from '@/src/lib/productivity/period'
import { round } from './stats'

export type BillingKind = 'ONE_TIME' | 'MONTHLY' | 'YEARLY' | null | undefined

/** Recurring revenue per month: monthly counts whole, yearly 1/12, one-time none. */
export function monthlyEquivalent(
  billing: BillingKind,
  amount: number,
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0
  if (billing === 'MONTHLY') return round(amount)
  if (billing === 'YEARLY') return round(amount / 12)
  return 0
}

export const annualize = (monthly: number): number => round(monthly * 12)

export function monthKey(at: Date, timeZone: string): string {
  return localDayKey(at, timeZone).slice(0, 7)
}

export const MAX_TREND_MONTHS = 36

/** Every `YYYY-MM` from the month of `from` to the month of `to` (exclusive end). */
export function monthKeysBetween(
  from: Date,
  to: Date,
  timeZone: string,
): string[] {
  const last = monthKey(
    new Date(Math.max(to.getTime() - 1, from.getTime())),
    timeZone,
  )
  const keys: string[] = []
  let [year, month] = monthKey(from, timeZone).split('-').map(Number)
  while (keys.length < MAX_TREND_MONTHS) {
    const key = `${year}-${String(month).padStart(2, '0')}`
    keys.push(key)
    if (key >= last) break
    month++
    if (month > 12) {
      month = 1
      year++
    }
  }
  return keys
}

/** `2026-03` -> `03/2026`. */
export function monthLabel(key: string): string {
  const [year, month] = key.split('-')
  return `${month}/${year}`
}
