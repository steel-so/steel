import { describe, expect, it } from 'vitest'
import { formatReportCell } from '@/app/_components/crm/report/query-helpers'

describe('formatReportCell()', () => {
  it('shows an ISO timestamp as dd/MM/yyyy HH:mm', () => {
    expect(formatReportCell('2026-12-09T12:12:11.982Z')).toMatch(
      /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/,
    )
  })

  it('leaves already formatted text and plain strings alone', () => {
    expect(formatReportCell('09/12/2026 09:12')).toBe('09/12/2026 09:12')
    expect(formatReportCell('Nova')).toBe('Nova')
  })

  it('renders empty, boolean and list values', () => {
    expect(formatReportCell(null)).toBe('—')
    expect(formatReportCell('')).toBe('—')
    expect(formatReportCell(true)).toBe('Sim')
    expect(formatReportCell(['a', 'b'])).toBe('a, b')
  })
})
