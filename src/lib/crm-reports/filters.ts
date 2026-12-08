import { validationError } from '@/src/errors'
import { LEAD_ORIGINS } from '@/src/lib/crm-lead-origin'
import type { ReportFilters } from '@/src/lib/crm-reports/types'
import { err, ok, type Result } from '@/src/lib/result'

/**
 * Report filters as they travel in a URL, a saved view and the API query.
 * The serialized form is a flat record of strings (`period`, `from`, `to`
 * and comma-separated lists); `parseReportFilters` turns it into the
 * `ReportFilters` of the contract, and `serializeReportFilters` goes back.
 *
 * Dates are civil days in America/Sao_Paulo (UTC-3, no daylight saving
 * since 2019): `from` is the start of its day and `to` the last millisecond
 * of its day.
 */

export const REPORT_PERIOD_PRESETS = [
  { id: 'today', label: 'Hoje' },
  { id: '7d', label: 'Últimos 7 dias' },
  { id: '30d', label: 'Últimos 30 dias' },
  { id: '90d', label: 'Últimos 90 dias' },
  { id: 'month', label: 'Este mês' },
  { id: 'last-month', label: 'Mês passado' },
  { id: 'quarter', label: 'Este trimestre' },
  { id: 'year', label: 'Este ano' },
] as const

export type ReportPeriodPreset = (typeof REPORT_PERIOD_PRESETS)[number]['id']

export const DEFAULT_REPORT_PERIOD: ReportPeriodPreset = '30d'

export const REPORT_FILTER_LIST_KEYS = [
  'campaignIds',
  'origins',
  'productIds',
  'segments',
  'channels',
  'userIds',
  'teamIds',
  'stages',
  'temperatures',
  'states',
  'customerStatus',
] as const

export type ReportFilterListKey = (typeof REPORT_FILTER_LIST_KEYS)[number]

export type SerializedReportFilters = Partial<Record<string, string>>

const MAX_LIST_ITEMS = 50
const MAX_RANGE_DAYS = 366 * 5
const BRT_OFFSET_HOURS = 3
const DAY_MS = 24 * 60 * 60 * 1000

const CHANNELS = ['EMAIL', 'WHATSAPP'] as const
const TEMPERATURES = ['COLD', 'WARM', 'HOT'] as const
const CUSTOMER_STATUS = ['ACTIVE', 'INACTIVE'] as const
const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/

const ENUM_LISTS: Partial<Record<ReportFilterListKey, readonly string[]>> = {
  channels: CHANNELS,
  temperatures: TEMPERATURES,
  customerStatus: CUSTOMER_STATUS,
  origins: LEAD_ORIGINS,
}

function startOfDay(year: number, monthIndex: number, day: number): Date {
  return new Date(Date.UTC(year, monthIndex, day, BRT_OFFSET_HOURS))
}

function localParts(now: Date) {
  const local = new Date(now.getTime() - BRT_OFFSET_HOURS * 60 * 60 * 1000)
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth(),
    day: local.getUTCDate(),
  }
}

/** `[from, to]` of a preset, relative to `now`. */
export function resolvePeriodPreset(
  preset: ReportPeriodPreset,
  now: Date,
): { from: Date; to: Date } {
  const { year, month, day } = localParts(now)
  const endOfToday = new Date(startOfDay(year, month, day + 1).getTime() - 1)
  switch (preset) {
    case 'today':
      return { from: startOfDay(year, month, day), to: endOfToday }
    case '7d':
      return { from: startOfDay(year, month, day - 6), to: endOfToday }
    case '30d':
      return { from: startOfDay(year, month, day - 29), to: endOfToday }
    case '90d':
      return { from: startOfDay(year, month, day - 89), to: endOfToday }
    case 'month':
      return { from: startOfDay(year, month, 1), to: endOfToday }
    case 'last-month':
      return {
        from: startOfDay(year, month - 1, 1),
        to: new Date(startOfDay(year, month, 1).getTime() - 1),
      }
    case 'quarter':
      return {
        from: startOfDay(year, month - (month % 3), 1),
        to: endOfToday,
      }
    case 'year':
      return { from: startOfDay(year, 0, 1), to: endOfToday }
  }
}

function isPreset(value: string): value is ReportPeriodPreset {
  return REPORT_PERIOD_PRESETS.some((preset) => preset.id === value)
}

/** `2026-11-30` to the start of that civil day; null when it is not a real date. */
export function parseDayKey(value: string, endOfDay = false): Date | null {
  const match = DAY_KEY.exec(value)
  if (!match) return null
  const [, y, m, d] = match.map(Number) as [number, number, number, number]
  const start = startOfDay(y, m - 1, d)
  const roundTrip = new Date(start.getTime() - BRT_OFFSET_HOURS * 3_600_000)
  if (
    roundTrip.getUTCFullYear() !== y ||
    roundTrip.getUTCMonth() !== m - 1 ||
    roundTrip.getUTCDate() !== d
  ) {
    return null
  }
  return endOfDay ? new Date(start.getTime() + DAY_MS - 1) : start
}

/** Civil day (America/Sao_Paulo) of an instant as `YYYY-MM-DD`. */
export function toDayKey(date: Date): string {
  const { year, month, day } = localParts(date)
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function parseList(
  key: ReportFilterListKey,
  raw: string | undefined,
): Result<string[] | undefined> {
  if (raw === undefined || raw.trim() === '') return ok(undefined)
  const items = [
    ...new Set(
      raw
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ]
  if (items.length === 0) return ok(undefined)
  if (items.length > MAX_LIST_ITEMS) {
    return err(
      validationError(
        `O filtro ${key} aceita no máximo ${MAX_LIST_ITEMS} valores`,
      ),
    )
  }
  const allowed = ENUM_LISTS[key]
  const invalid = allowed ? items.find((item) => !allowed.includes(item)) : null
  if (invalid) {
    return err(
      validationError(`Valor inválido no filtro ${key}: ${invalid}`, {
        key,
        value: invalid,
      }),
    )
  }
  return ok(items)
}

/**
 * Serialized filters (URL, saved view, API query) to `ReportFilters`.
 * Without `from`/`to`, the `period` preset applies (default: last 30 days).
 */
export function parseReportFilters(
  input: SerializedReportFilters,
  now: Date = new Date(),
): Result<ReportFilters> {
  let from: Date
  let to: Date

  if (input.from || input.to) {
    const parsedFrom = parseDayKey(input.from ?? '')
    const parsedTo = parseDayKey(input.to ?? '', true)
    if (!parsedFrom || !parsedTo) {
      return err(validationError('Período inválido: use datas AAAA-MM-DD'))
    }
    from = parsedFrom
    to = parsedTo
  } else {
    const period = input.period || DEFAULT_REPORT_PERIOD
    if (!isPreset(period)) {
      return err(validationError(`Período desconhecido: ${period}`))
    }
    ;({ from, to } = resolvePeriodPreset(period, now))
  }

  if (from.getTime() > to.getTime()) {
    return err(validationError('A data inicial vem depois da final'))
  }
  if ((to.getTime() - from.getTime()) / DAY_MS > MAX_RANGE_DAYS) {
    return err(validationError('O período passa do limite de 5 anos'))
  }

  const filters: ReportFilters = { from, to }
  for (const key of REPORT_FILTER_LIST_KEYS) {
    const list = parseList(key, input[key])
    if (!list.ok) return list
    if (list.value) {
      ;(filters as unknown as Record<string, string[]>)[key] = list.value
    }
  }
  return ok(filters)
}

/** `ReportFilters` back to the flat record (explicit dates, no preset). */
export function serializeReportFilters(
  filters: ReportFilters,
): Record<string, string> {
  const out: Record<string, string> = {
    from: toDayKey(filters.from),
    to: toDayKey(filters.to),
  }
  for (const key of REPORT_FILTER_LIST_KEYS) {
    const list = filters[key] as string[] | undefined
    if (list && list.length > 0) out[key] = list.join(',')
  }
  return out
}

/** Which preset (if any) the range corresponds to right now. */
export function matchPeriodPreset(
  from: Date,
  to: Date,
  now: Date = new Date(),
): ReportPeriodPreset | null {
  for (const preset of REPORT_PERIOD_PRESETS) {
    const range = resolvePeriodPreset(preset.id, now)
    if (
      range.from.getTime() === from.getTime() &&
      range.to.getTime() === to.getTime()
    ) {
      return preset.id
    }
  }
  return null
}

/** Flat record from a query string (first value of each key wins). */
export function searchParamsToRecord(
  params: URLSearchParams,
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of params) {
    if (!(key in out)) out[key] = value
  }
  return out
}

/** Keeps only the keys that are report filters (saved views, URL cleanup). */
export function pickFilterParams(
  input: Record<string, string | undefined>,
): Record<string, string> {
  const allowed = new Set<string>([
    'period',
    'from',
    'to',
    ...REPORT_FILTER_LIST_KEYS,
  ])
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(input)) {
    if (allowed.has(key) && value) out[key] = value
  }
  return out
}
