import { formatReportValue as formatSharedValue } from '@/src/lib/crm-reports/format'
import type { ReportFormat } from '@/src/lib/crm-reports/types'

export const NO_DATA = 'Sem dados'

const integer = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const money = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

/** `93784` -> `1 d 2 h`: the two largest non-zero units. */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  const units = [
    ['d', Math.floor(total / 86400)],
    ['h', Math.floor((total % 86400) / 3600)],
    ['min', Math.floor((total % 3600) / 60)],
    ['s', total % 60],
  ] as const
  const shown = units.filter(([, amount]) => amount > 0).slice(0, 2)
  if (shown.length === 0) return '0 s'
  return shown.map(([unit, amount]) => `${amount} ${unit}`).join(' ')
}

export function formatReportValue(
  value: unknown,
  format: ReportFormat,
): string {
  if (value === null || value === undefined || value === '') return NO_DATA
  if (format === 'text') return String(value)
  if (format === 'date') {
    const date = new Date(String(value))
    return Number.isNaN(date.getTime())
      ? NO_DATA
      : date.toLocaleDateString('pt-BR')
  }
  const number = Number(value)
  if (!Number.isFinite(number)) return NO_DATA
  switch (format) {
    case 'int':
      return integer.format(number)
    case 'percent':
      return formatSharedValue(number, 'percent', NO_DATA)
    case 'currency':
      return money.format(number)
    case 'duration':
      return formatDuration(number)
  }
}
