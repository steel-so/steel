import { describe, expect, it } from 'vitest'
import {
  formatDuration,
  formatReportValue,
  toDateValue,
  toFiniteNumber,
} from '@/src/lib/crm-reports/format'

const NBSP = ' '

describe('formatReportValue', () => {
  it('renders integers with the pt-BR thousands separator', () => {
    expect(formatReportValue(1234567, 'int')).toBe('1.234.567')
    expect(formatReportValue(0, 'int')).toBe('0')
    expect(formatReportValue('42', 'int')).toBe('42')
  })

  it('renders percent from a ratio with one decimal', () => {
    expect(formatReportValue(0.1234, 'percent')).toBe('12,3%')
    expect(formatReportValue(1, 'percent')).toBe('100,0%')
    expect(formatReportValue(0, 'percent')).toBe('0,0%')
  })

  it('renders currency in BRL', () => {
    expect(formatReportValue(1234.5, 'currency')).toBe(`R$${NBSP}1.234,50`)
    expect(formatReportValue(0, 'currency')).toBe(`R$${NBSP}0,00`)
  })

  it('renders dates in the Sao Paulo time zone', () => {
    expect(formatReportValue('2026-11-30T02:00:00.000Z', 'date')).toBe(
      '29/11/2026',
    )
    expect(
      formatReportValue(new Date('2026-11-30T12:00:00.000Z'), 'date'),
    ).toBe('30/11/2026')
  })

  it('shows the placeholder for null, undefined, blank and garbage', () => {
    for (const format of [
      'int',
      'percent',
      'currency',
      'duration',
      'date',
    ] as const) {
      expect(formatReportValue(null, format)).toBe('—')
      expect(formatReportValue(undefined, format)).toBe('—')
      expect(formatReportValue('', format)).toBe('—')
      expect(formatReportValue('abc', format)).toBe('—')
    }
    expect(formatReportValue(null, 'int', '')).toBe('')
    expect(formatReportValue(Number.NaN, 'int')).toBe('—')
  })

  it('stringifies text as is', () => {
    expect(formatReportValue('Black Friday', 'text')).toBe('Black Friday')
    expect(formatReportValue(7, 'text')).toBe('7')
  })
})

describe('formatDuration', () => {
  it.each([
    [0, '0s'],
    [45, '45s'],
    [60, '1min'],
    [3_660, '1h 1min'],
    [93_784, '1d 2h'],
    [86_400, '1d'],
  ])('formats %i seconds as %s', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected)
  })

  it('never goes negative', () => {
    expect(formatDuration(-30)).toBe('0s')
  })
})

describe('value coercion', () => {
  it('reads finite numbers only', () => {
    expect(toFiniteNumber(3)).toBe(3)
    expect(toFiniteNumber('3.5')).toBe(3.5)
    expect(toFiniteNumber(' ')).toBeNull()
    expect(toFiniteNumber(Number.POSITIVE_INFINITY)).toBeNull()
    expect(toFiniteNumber({})).toBeNull()
  })

  it('reads valid dates only', () => {
    expect(toDateValue('2026-01-01')?.getUTCFullYear()).toBe(2026)
    expect(toDateValue('nope')).toBeNull()
    expect(toDateValue(new Date('x'))).toBeNull()
    expect(toDateValue(5)).toBeNull()
  })
})
