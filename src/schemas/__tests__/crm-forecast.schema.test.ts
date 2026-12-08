import { describe, expect, it } from 'vitest'
import { ForecastSchema, GetCrmForecastSchema } from '../crm-forecast.schema'

describe('GetCrmForecastSchema', () => {
  it('should default to the monthly period', () => {
    expect(GetCrmForecastSchema.parse({})).toEqual({ period: 'MONTH' })
    expect(GetCrmForecastSchema.parse({ period: 'QUARTER' }).period).toBe(
      'QUARTER',
    )
  })

  it('should reject unsupported periods', () => {
    expect(GetCrmForecastSchema.safeParse({ period: 'YEAR' }).success).toBe(
      false,
    )
  })
})

const noCloseDate = { count: 0, amount: 0, weightedAmount: 0, items: [] }

describe('ForecastSchema', () => {
  const row = {
    ownerId: 'u1',
    ownerName: 'Ana',
    periodKey: '2026-09',
    wonAmount: 1000,
    weightedOpenAmount: 500,
    forecastAmount: 1500,
    openCount: 2,
    wonCount: 1,
    quotaAmount: 0,
    attainmentPct: null,
  }

  it('should accept rows without a quota (null attainment)', () => {
    expect(
      ForecastSchema.safeParse({ period: 'MONTH', rows: [row], noCloseDate })
        .success,
    ).toBe(true)
  })

  it('should reject rows missing numeric totals', () => {
    const { forecastAmount: _omit, ...incomplete } = row
    expect(
      ForecastSchema.safeParse({
        period: 'MONTH',
        rows: [incomplete],
        noCloseDate,
      }).success,
    ).toBe(false)
  })

  it('should require the no-close-date bucket', () => {
    expect(
      ForecastSchema.safeParse({ period: 'MONTH', rows: [] }).success,
    ).toBe(false)
  })

  it('should accept a bucket with listed deals', () => {
    const result = ForecastSchema.safeParse({
      period: 'MONTH',
      rows: [],
      noCloseDate: {
        count: 1,
        amount: 1000,
        weightedAmount: 500,
        items: [
          {
            id: 'o1',
            name: 'Acme',
            ownerId: null,
            ownerName: 'Sem responsável',
            amount: null,
            probability: 50,
            stageName: 'Proposta',
          },
        ],
      },
    })
    expect(result.success).toBe(true)
  })
})
