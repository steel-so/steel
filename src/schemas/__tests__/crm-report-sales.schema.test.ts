import { describe, expect, it } from 'vitest'
import { SalesReportQuerySchema } from '../crm-report-sales.schema'

describe('SalesReportQuerySchema', () => {
  it('should read civil days in São Paulo with the end day included', () => {
    const parsed = SalesReportQuerySchema.parse({
      from: '2026-12-01',
      to: '2026-12-31',
    })

    expect(parsed.from.toISOString()).toBe('2026-12-01T03:00:00.000Z')
    expect(parsed.to.toISOString()).toBe('2027-01-01T03:00:00.000Z')
  })

  it('should take full ISO instants as they are', () => {
    const parsed = SalesReportQuerySchema.parse({
      from: '2026-12-01T10:00:00.000Z',
      to: '2026-12-02T10:00:00.000Z',
    })

    expect(parsed.from.toISOString()).toBe('2026-12-01T10:00:00.000Z')
    expect(parsed.to.toISOString()).toBe('2026-12-02T10:00:00.000Z')
  })

  it('should default to the last 30 days', () => {
    const before = Date.now()
    const parsed = SalesReportQuerySchema.parse({})

    expect(parsed.to.getTime()).toBeGreaterThanOrEqual(before)
    expect(parsed.to.getTime() - parsed.from.getTime()).toBe(
      30 * 24 * 60 * 60 * 1000,
    )
  })

  it('should split the comma-separated lists and leave out the empty ones', () => {
    const parsed = SalesReportQuerySchema.parse({
      from: '2026-12-01',
      to: '2026-12-31',
      origins: 'WhatsApp, Indicação',
      userIds: 'u1,u2',
      channels: 'EMAIL,WHATSAPP',
      temperatures: 'HOT',
      stages: 'PROPOSAL_SENT,WON',
      customerStatus: '',
    })

    expect(parsed.origins).toEqual(['WhatsApp', 'Indicação'])
    expect(parsed.userIds).toEqual(['u1', 'u2'])
    expect(parsed.channels).toEqual(['EMAIL', 'WHATSAPP'])
    expect(parsed.temperatures).toEqual(['HOT'])
    expect(parsed.stages).toEqual(['PROPOSAL_SENT', 'WON'])
    expect(parsed).not.toHaveProperty('customerStatus')
    expect(parsed).not.toHaveProperty('teamIds')
  })

  it('should reject values outside the enums', () => {
    for (const bad of [
      { channels: 'SMS' },
      { temperatures: 'QUALIFIED' },
      { stages: 'NOPE' },
      { customerStatus: 'GONE' },
    ]) {
      expect(SalesReportQuerySchema.safeParse(bad).success).toBe(false)
    }
  })

  it('should reject an unreadable date or an inverted period', () => {
    expect(SalesReportQuerySchema.safeParse({ from: 'ontem' }).success).toBe(
      false,
    )
    expect(
      SalesReportQuerySchema.safeParse({ from: '2026-12-31', to: '2026-12-01' })
        .success,
    ).toBe(false)
  })
})
