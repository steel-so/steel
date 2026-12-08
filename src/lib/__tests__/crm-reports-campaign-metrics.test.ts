import { describe, expect, it } from 'vitest'
import {
  addFunnels,
  addResults,
  costPer,
  deriveMetrics,
  emptyFunnel,
  emptyResults,
  funnelFromRecipients,
  type RecipientFacts,
  ratio,
  sumInvestment,
} from '@/src/lib/crm-reports/campaigns/metrics'

function recipient(overrides: Partial<RecipientFacts> = {}): RecipientFacts {
  return {
    emailStatus: 'NONE',
    emailSentAt: null,
    emailDeliveredAt: null,
    emailOpenedAt: null,
    emailClickedAt: null,
    emailBouncedAt: null,
    whatsappStatus: 'NONE',
    whatsappSentAt: null,
    whatsappDeliveredAt: null,
    whatsappReadAt: null,
    whatsappClickedAt: null,
    whatsappRepliedAt: null,
    ...overrides,
  }
}

const at = new Date('2026-11-02T12:00:00.000Z')

describe('costPer', () => {
  it('divides the investment by the count', () => {
    expect(costPer(1000, 4)).toBe(250)
    expect(costPer(10, 3)).toBeCloseTo(3.3333, 4)
  })

  it('is null without investment, with zero investment or with no result', () => {
    expect(costPer(null, 4)).toBeNull()
    expect(costPer(undefined, 4)).toBeNull()
    expect(costPer(0, 4)).toBeNull()
    expect(costPer(1000, 0)).toBeNull()
    expect(costPer(-5, 2)).toBeNull()
    expect(costPer(Number.NaN, 2)).toBeNull()
  })
})

describe('ratio', () => {
  it('is null when the whole is zero', () => {
    expect(ratio(3, 0)).toBeNull()
    expect(ratio(0, 0)).toBeNull()
  })

  it('divides otherwise, including a zero part', () => {
    expect(ratio(1, 4)).toBe(0.25)
    expect(ratio(0, 4)).toBe(0)
  })
})

describe('deriveMetrics', () => {
  const results = {
    ...emptyResults(),
    leads: 10,
    opportunities: 4,
    won: 2,
  }

  it('computes both conversion rates and the three costs', () => {
    expect(deriveMetrics(100, results, 2000)).toEqual({
      conversionRecipients: 0.02,
      conversionLeads: 0.2,
      costPerLead: 200,
      costPerOpportunity: 500,
      costPerSale: 1000,
    })
  })

  it('leaves costs empty without investment and rates empty without a base', () => {
    expect(deriveMetrics(0, emptyResults(), null)).toEqual({
      conversionRecipients: null,
      conversionLeads: null,
      costPerLead: null,
      costPerOpportunity: null,
      costPerSale: null,
    })
  })

  it('leaves only the cost whose count is zero empty', () => {
    const metrics = deriveMetrics(
      50,
      { ...emptyResults(), leads: 5, opportunities: 0, won: 0 },
      500,
    )
    expect(metrics.costPerLead).toBe(100)
    expect(metrics.costPerOpportunity).toBeNull()
    expect(metrics.costPerSale).toBeNull()
    expect(metrics.conversionLeads).toBe(0)
  })
})

describe('sumInvestment', () => {
  it('sums the informed values', () => {
    expect(sumInvestment([100, null, 50.5, undefined])).toBe(150.5)
  })

  it('is null when nothing was informed', () => {
    expect(sumInvestment([])).toBeNull()
    expect(sumInvestment([null, undefined])).toBeNull()
  })

  it('keeps a real zero', () => {
    expect(sumInvestment([0])).toBe(0)
  })
})

describe('funnelFromRecipients', () => {
  const rows = [
    recipient({
      emailStatus: 'SENT',
      emailSentAt: at,
      emailDeliveredAt: at,
      emailOpenedAt: at,
      emailClickedAt: at,
    }),
    recipient({ emailStatus: 'FAILED' }),
    recipient({ emailStatus: 'SENT', emailSentAt: at, emailBouncedAt: at }),
    recipient({
      whatsappStatus: 'SENT',
      whatsappSentAt: at,
      whatsappDeliveredAt: at,
      whatsappReadAt: at,
      whatsappClickedAt: at,
      whatsappRepliedAt: at,
    }),
    recipient({ whatsappStatus: 'FAILED' }),
    recipient(),
  ]

  it('counts both channels and skips rows with no channel', () => {
    const funnel = funnelFromRecipients(rows)
    expect(funnel.recipients).toBe(5)
    expect(funnel.email).toEqual({
      recipients: 3,
      sent: 2,
      delivered: 1,
      opened: 1,
      clicked: 1,
      failed: 2,
      replied: 0,
    })
    expect(funnel.whatsapp).toEqual({
      recipients: 2,
      sent: 1,
      delivered: 1,
      opened: 1,
      clicked: 1,
      failed: 1,
      replied: 1,
    })
    expect(funnel.total).toEqual({
      sent: 3,
      delivered: 2,
      opened: 2,
      clicked: 2,
      failed: 3,
      replied: 1,
    })
  })

  it('limits the count to the selected channels', () => {
    const email = funnelFromRecipients(rows, ['EMAIL'])
    expect(email.recipients).toBe(3)
    expect(email.whatsapp.recipients).toBe(0)
    expect(email.total.sent).toBe(2)
    const whatsapp = funnelFromRecipients(rows, ['WHATSAPP'])
    expect(whatsapp.recipients).toBe(2)
    expect(whatsapp.total.replied).toBe(1)
  })

  it('counts a contact reached on both channels once as a recipient', () => {
    const funnel = funnelFromRecipients([
      recipient({
        emailStatus: 'SENT',
        emailSentAt: at,
        whatsappStatus: 'SENT',
        whatsappSentAt: at,
      }),
    ])
    expect(funnel.recipients).toBe(1)
    expect(funnel.total.sent).toBe(2)
  })

  it('is all zeros for no rows', () => {
    expect(funnelFromRecipients([])).toEqual(emptyFunnel())
  })
})

describe('aggregation helpers', () => {
  it('adds funnels and results in place', () => {
    const a = funnelFromRecipients([
      recipient({ emailStatus: 'SENT', emailSentAt: at }),
    ])
    const b = funnelFromRecipients([
      recipient({ whatsappStatus: 'SENT', whatsappSentAt: at }),
    ])
    const sum = addFunnels(emptyFunnel(), a)
    addFunnels(sum, b)
    expect(sum.recipients).toBe(2)
    expect(sum.total.sent).toBe(2)
    expect(sum.email.sent).toBe(1)
    expect(sum.whatsapp.sent).toBe(1)

    const results = addResults(emptyResults(), { ...emptyResults(), won: 2 })
    addResults(results, { ...emptyResults(), won: 1, revenue: 10.5 })
    expect(results.won).toBe(3)
    expect(results.revenue).toBe(10.5)
  })
})
