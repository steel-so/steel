import type { ReportFormat } from '@/src/lib/crm-reports/types'

/**
 * pt-BR rendering of report values, shared by the screen, CSV, XLSX and PDF.
 *
 * Value conventions (the contract in types.ts): `percent` is a ratio (0.25 is
 * 25%), `duration` is in seconds, `currency` is a BRL number, `date` is an ISO
 * string or a Date, and null means "sem dados".
 */

export const EMPTY_VALUE_LABEL = '—'

const integer = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const percent = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})
const currency = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})
const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Sao_Paulo',
})

export function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

export function toDateValue(value: unknown): Date | null {
  if (value instanceof Date)
    return Number.isNaN(value.getTime()) ? null : value
  if (typeof value === 'string' && value !== '') {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  return null
}

/** `93784` seconds becomes `1d 2h 3min`; below a minute, `45s`. */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  if (total < 60) return `${total}s`
  const days = Math.floor(total / 86_400)
  const hours = Math.floor((total % 86_400) / 3_600)
  const minutes = Math.floor((total % 3_600) / 60)
  const parts: string[] = []
  if (days > 0) parts.push(`${days}d`)
  if (hours > 0) parts.push(`${hours}h`)
  if (minutes > 0 && days === 0) parts.push(`${minutes}min`)
  return parts.join(' ')
}

export function formatReportValue(
  value: unknown,
  format: ReportFormat,
  empty = EMPTY_VALUE_LABEL,
): string {
  if (value === null || value === undefined || value === '') return empty
  switch (format) {
    case 'int': {
      const n = toFiniteNumber(value)
      return n === null ? empty : integer.format(n)
    }
    case 'percent': {
      const n = toFiniteNumber(value)
      return n === null ? empty : percent.format(n)
    }
    case 'currency': {
      const n = toFiniteNumber(value)
      return n === null ? empty : currency.format(n)
    }
    case 'duration': {
      const n = toFiniteNumber(value)
      return n === null ? empty : formatDuration(n)
    }
    case 'date': {
      const date = toDateValue(value)
      return date === null ? empty : dateFormat.format(date)
    }
    default:
      return String(value)
  }
}
