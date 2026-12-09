import { describe, expect, it } from 'vitest'
import {
  applyOperation,
  formatIndicator,
  NO_DATA_LABEL,
} from '@/src/lib/calculated-indicator'

const plain = (text: string) => text.replace(/ /g, ' ')

describe('applyOperation', () => {
  it('applies each operation', () => {
    expect(applyOperation('divide', 10, 4)).toBe(2.5)
    expect(applyOperation('multiply', 3, 4)).toBe(12)
    expect(applyOperation('subtract', 3, 4)).toBe(-1)
    expect(applyOperation('add', 3, 4)).toBe(7)
  })

  it('has no result when dividing by zero', () => {
    expect(applyOperation('divide', 5, 0)).toBeNull()
    expect(applyOperation('divide', 0, 0)).toBeNull()
  })

  it('still divides zero by something', () => {
    expect(applyOperation('divide', 0, 5)).toBe(0)
  })

  it('never returns a non-finite number', () => {
    expect(applyOperation('multiply', Number.MAX_VALUE, 10)).toBeNull()
  })

  it('divides a manual amount by a count (cost per lead)', () => {
    expect(applyOperation('divide', 5000, 40)).toBe(125)
  })
})

describe('formatIndicator', () => {
  it('says there is no data for a missing result', () => {
    expect(formatIndicator(null, 'number')).toBe(NO_DATA_LABEL)
    expect(formatIndicator(Number.NaN, 'percent')).toBe(NO_DATA_LABEL)
    expect(formatIndicator(Number.POSITIVE_INFINITY, 'currency')).toBe(
      NO_DATA_LABEL,
    )
  })

  it('formats a plain number in pt-BR', () => {
    expect(formatIndicator(1234.5, 'number')).toBe('1.234,5')
    expect(formatIndicator(7, 'number')).toBe('7')
    expect(formatIndicator(1 / 3, 'number')).toBe('0,33')
  })

  it('multiplies by 100 for a percentage', () => {
    expect(formatIndicator(0.125, 'percent')).toBe('12,5%')
    expect(formatIndicator(0.25, 'percent')).toBe('25%')
    expect(formatIndicator(0, 'percent')).toBe('0%')
  })

  it('formats reais with two decimals', () => {
    expect(plain(formatIndicator(1234.56, 'currency'))).toBe('R$ 1.234,56')
    expect(plain(formatIndicator(125, 'currency'))).toBe('R$ 125,00')
  })

  it('honours the number of decimals', () => {
    expect(formatIndicator(2.5, 'number', 0)).toBe('3')
    expect(formatIndicator(2, 'number', 2)).toBe('2,00')
    expect(formatIndicator(0.12346, 'percent', 2)).toBe('12,35%')
    expect(plain(formatIndicator(10, 'currency', 0))).toBe('R$ 10')
  })
})
