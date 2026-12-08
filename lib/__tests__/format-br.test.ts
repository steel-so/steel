import { describe, expect, it } from 'vitest'
import { formatBrl, formatDateBr, formatDateTimeBr } from '../format-br'

describe('format-br', () => {
  it('formats dates in São Paulo time', () => {
    expect(formatDateBr('2026-03-10T02:30:00.000Z')).toBe('09/03/2026')
  })

  it('formats date and time as dd/MM/yyyy HH:mm', () => {
    expect(formatDateTimeBr('2026-03-10T15:45:00.000Z')).toBe(
      '10/03/2026 12:45',
    )
  })

  it('formats currency in BRL', () => {
    expect(formatBrl(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50')
  })
})
