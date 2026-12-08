import { beforeEach, describe, expect, it, vi } from 'vitest'
import { forbidden } from '@/src/errors'
import {
  buildCampaignsReport,
  campaignsReport,
  CAMPAIGNS_REPORT_MAX_RECIPIENTS,
} from '@/src/lib/crm-reports/campaigns/report'
import type { ReportFilters } from '@/src/lib/crm-reports/types'
import { err, ok } from '@/src/lib/result'

const repo = vi.hoisted(() => ({
  listCampaigns: vi.fn(),
  countRecipients: vi.fn(),
  listRecipients: vi.fn(),
  listConversionTouches: vi.fn(),
  listTouches: vi.fn(),
  listLeads: vi.fn(),
  listTeamMemberIds: vi.fn(),
  listCustomerStatusByLead: vi.fn(),
  listOpportunities: vi.fn(),
  listSentProposals: vi.fn(),
}))
const authz = vi.hoisted(() => ({ assertModuleMember: vi.fn() }))

vi.mock('@/src/repositories/crm-campaign-report.repository', () => ({
  CrmCampaignReportRepository: repo,
}))
vi.mock('@/src/services/authz', () => authz)

const NOW = new Date('2026-12-08T18:00:00.000Z')
const d = (iso: string) => new Date(`${iso}T12:00:00.000Z`)

const FILTERS: ReportFilters = {
  from: new Date('2026-11-01T03:00:00.000Z'),
  to: new Date('2026-12-01T02:59:59.999Z'),
}

function recipient(overrides: Record<string, unknown>) {
  return {
    campaignId: 'A',
    leadId: null,
    personId: null,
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

function lead(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    temperature: 'COLD',
    stage: 'RECEIVED',
    source: null,
    segment: null,
    state: null,
    ownerId: null,
    convertedPersonId: null,
    closeResult: null,
    closedAt: null,
    closedAmount: null,
    ...overrides,
  }
}

function opportunity(overrides: Record<string, unknown>) {
  return {
    id: 'o?',
    leadId: null,
    pointOfContactId: null,
    createdAt: d('2026-11-20'),
    amount: 0,
    wonAt: null,
    lostAt: null,
    category: 'OPEN',
    ...overrides,
  }
}

const campaignA = {
  id: 'A',
  name: 'Black Friday',
  status: 'COMPLETED',
  startAt: d('2026-11-01'),
  createdAt: d('2026-10-25'),
  emailEnabled: true,
  whatsappEnabled: false,
  productId: null,
  investmentAmount: 1000,
}
const campaignB = {
  id: 'B',
  name: 'Reativação',
  status: 'SENDING',
  startAt: d('2026-11-10'),
  createdAt: d('2026-11-05'),
  emailEnabled: false,
  whatsappEnabled: true,
  productId: null,
  investmentAmount: null,
}

function seed() {
  repo.listCampaigns.mockResolvedValue(ok([campaignA, campaignB]))
  repo.countRecipients.mockResolvedValue(ok(5))
  repo.listRecipients.mockResolvedValue(
    ok([
      recipient({
        campaignId: 'A',
        leadId: 'L1',
        emailStatus: 'SENT',
        emailSentAt: d('2026-11-02'),
        emailDeliveredAt: d('2026-11-02'),
        emailOpenedAt: d('2026-11-02'),
        emailClickedAt: d('2026-11-02'),
      }),
      recipient({ campaignId: 'A', leadId: 'L2', emailStatus: 'FAILED' }),
      recipient({
        campaignId: 'A',
        personId: 'P1',
        emailStatus: 'SENT',
        emailSentAt: d('2026-11-02'),
      }),
      recipient({
        campaignId: 'B',
        leadId: 'L1',
        whatsappStatus: 'SENT',
        whatsappSentAt: d('2026-11-12'),
        whatsappDeliveredAt: d('2026-11-12'),
        whatsappReadAt: d('2026-11-12'),
        whatsappRepliedAt: d('2026-11-12'),
      }),
      recipient({
        campaignId: 'B',
        leadId: 'L3',
        whatsappStatus: 'SENT',
        whatsappSentAt: d('2026-11-12'),
      }),
    ]),
  )
  repo.listConversionTouches.mockResolvedValue(ok([]))
  repo.listLeads.mockResolvedValue(
    ok([
      lead('L1', { temperature: 'HOT', state: 'SP' }),
      lead('L2'),
      lead('L3', { temperature: 'WARM', state: 'RJ' }),
    ]),
  )
  repo.listTouches.mockResolvedValue(
    ok([
      { campaignId: 'A', leadId: 'L1', personId: null, at: d('2026-11-02') },
      { campaignId: 'A', leadId: null, personId: 'P1', at: d('2026-11-02') },
      { campaignId: 'B', leadId: 'L1', personId: null, at: d('2026-11-12') },
      { campaignId: 'B', leadId: 'L3', personId: null, at: d('2026-11-12') },
    ]),
  )
  repo.listTeamMemberIds.mockResolvedValue(ok([]))
  repo.listCustomerStatusByLead.mockResolvedValue(ok(new Map()))
  repo.listOpportunities.mockResolvedValue(
    ok([
      opportunity({
        id: 'O1',
        leadId: 'L1',
        createdAt: d('2026-11-20'),
        amount: 5000,
        category: 'WON',
      }),
      opportunity({
        id: 'O2',
        leadId: 'L1',
        createdAt: d('2026-12-20'),
        amount: 100,
        category: 'LOST',
      }),
      // created 100 days after the touch of L3: outside the window
      opportunity({
        id: 'O3',
        leadId: 'L3',
        createdAt: d('2027-02-25'),
        amount: 900,
        category: 'WON',
      }),
      opportunity({ id: 'O4', pointOfContactId: 'P1', amount: 300 }),
    ]),
  )
  repo.listSentProposals.mockResolvedValue(
    ok([
      { id: 'p1', opportunityId: 'O1', leadId: 'L1', sentAt: d('2026-11-21') },
      { id: 'p2', opportunityId: 'O3', leadId: 'L3', sentAt: d('2027-02-26') },
      { id: 'p3', opportunityId: null, leadId: 'L3', sentAt: d('2026-11-15') },
    ]),
  )
}

const row = (rows: Record<string, unknown>[], id: string | null) =>
  rows.find((r) => r.campaignId === id) as Record<string, unknown>

async function run(filters: ReportFilters = FILTERS) {
  const result = await buildCampaignsReport('w1', filters, NOW)
  expect(result.ok).toBe(true)
  if (!result.ok) throw new Error('unreachable')
  return result.value
}

beforeEach(() => {
  vi.clearAllMocks()
  seed()
})

describe('campaigns report numbers', () => {
  it('builds one row per campaign plus the total', async () => {
    const report = await run()
    expect(report.id).toBe('campaigns')
    expect(report.rows.map((r) => r.name)).toEqual([
      'Black Friday',
      'Reativação',
      'Total',
    ])
    expect(report.generatedAt).toBe(NOW.toISOString())
    expect(report.columns.length).toBeGreaterThan(20)
  })

  it('counts the delivery funnel per campaign', async () => {
    const { rows } = await run()
    expect(row(rows, 'A')).toMatchObject({
      recipients: 3,
      sent: 2,
      delivered: 1,
      opened: 1,
      failed: 1,
      clicks: 1,
      replies: 0,
      channels: 'E-mail',
      status: 'Concluída',
    })
    expect(row(rows, 'B')).toMatchObject({
      recipients: 2,
      sent: 2,
      delivered: 1,
      opened: 1,
      replies: 1,
      channels: 'WhatsApp',
      status: 'Enviando',
    })
  })

  it('gives a contact reached twice to the campaign that came first', async () => {
    const { rows } = await run()
    expect(row(rows, 'A')).toMatchObject({
      leads: 1,
      leadsHot: 1,
      leadsCold: 0,
    })
    expect(row(rows, 'B')).toMatchObject({
      leads: 1,
      leadsWarm: 1,
      leadsHot: 0,
    })
  })

  it('attributes opportunities, sales, revenue and proposals inside the window', async () => {
    const { rows } = await run()
    expect(row(rows, 'A')).toMatchObject({
      opportunities: 3,
      won: 1,
      lost: 1,
      revenue: 5000,
      proposals: 1,
    })
    expect(row(rows, 'B')).toMatchObject({
      opportunities: 0,
      won: 0,
      revenue: 0,
      proposals: 1,
    })
  })

  it('computes conversion and costs, leaving empty what has no investment', async () => {
    const { rows } = await run()
    expect(row(rows, 'A')).toMatchObject({
      investment: 1000,
      conversionRecipients: 1 / 3,
      conversionLeads: 1,
      costPerLead: 1000,
      costPerOpportunity: 1000 / 3,
      costPerSale: 1000,
    })
    expect(row(rows, 'B')).toMatchObject({
      investment: null,
      costPerLead: null,
      costPerOpportunity: null,
      costPerSale: null,
      conversionRecipients: 0,
    })
  })

  it('aggregates the total with the cost of the invested campaigns only', async () => {
    const { rows, kpis } = await run()
    expect(row(rows, null)).toMatchObject({
      isTotal: true,
      recipients: 5,
      sent: 4,
      leads: 2,
      opportunities: 3,
      won: 1,
      revenue: 5000,
      investment: 1000,
      costPerLead: 1000,
      costPerSale: 1000,
    })
    const value = (key: string) => kpis.find((k) => k.key === key)?.value
    expect(value('campaigns')).toBe(2)
    expect(value('won')).toBe(1)
    expect(value('revenue')).toBe(5000)
    expect(value('investment')).toBe(1000)
    expect(value('costPerLead')).toBe(1000)
    expect(value('conversionRecipients')).toBe(1 / 5)
  })

  it('exposes the funnel and the per-channel split as series', async () => {
    const { series } = await run()
    const funnel = series?.find((s) => s.key === 'funnel')
    expect(funnel?.points.map((p) => [p.label, p.value])).toEqual([
      ['Destinatários', 5],
      ['Enviados', 4],
      ['Entregues', 2],
      ['Abertos/lidos', 2],
      ['Cliques', 1],
      ['Leads', 2],
      ['Oportunidades', 3],
      ['Propostas', 2],
      ['Vendas', 1],
    ])
    const sent = series?.find((s) => s.key === 'channel-sent')
    expect(sent?.points).toEqual([
      { label: 'E-mail', value: 2 },
      { label: 'WhatsApp', value: 2 },
    ])
    expect(
      series?.find((s) => s.key === 'revenue-by-campaign')?.points,
    ).toEqual([{ label: 'Black Friday', value: 5000 }])
  })

  it('counts a lead closed without an opportunity as a sale', async () => {
    repo.listLeads.mockResolvedValue(
      ok([
        lead('L1', {
          temperature: 'HOT',
          closeResult: 'WON',
          closedAt: d('2026-11-25'),
          closedAmount: 777,
        }),
        lead('L2'),
        lead('L3', {
          closeResult: 'LOST',
          closedAt: d('2026-11-30'),
        }),
      ]),
    )
    repo.listOpportunities.mockResolvedValue(ok([]))
    const { rows } = await run()
    expect(row(rows, 'A')).toMatchObject({ won: 1, revenue: 777, lost: 0 })
    expect(row(rows, 'B')).toMatchObject({ won: 0, lost: 1 })
  })

  it('does not double count a lead closed with an opportunity', async () => {
    repo.listLeads.mockResolvedValue(
      ok([
        lead('L1', {
          closeResult: 'WON',
          closedAt: d('2026-11-25'),
          closedAmount: 777,
        }),
        lead('L2'),
        lead('L3'),
      ]),
    )
    const { rows } = await run()
    expect(row(rows, 'A')).toMatchObject({ won: 1, revenue: 5000 })
  })
})

describe('campaigns report filters', () => {
  it('narrows contacts by temperature, dropping unidentified recipients', async () => {
    const { rows } = await run({ ...FILTERS, temperatures: ['WARM'] })
    expect(row(rows, 'A')).toMatchObject({
      recipients: 0,
      leads: 0,
      opportunities: 0,
      won: 0,
    })
    expect(row(rows, 'B')).toMatchObject({ recipients: 1, leads: 1 })
    expect(row(rows, null)).toMatchObject({ recipients: 1, leads: 1 })
  })

  it('narrows by state and by team', async () => {
    const byState = await run({ ...FILTERS, states: ['sp'] })
    expect(row(byState.rows, 'A')).toMatchObject({ leads: 1, recipients: 1 })
    expect(row(byState.rows, 'B')).toMatchObject({ leads: 0, recipients: 1 })

    repo.listLeads.mockResolvedValue(
      ok([
        lead('L1', { ownerId: 'u1' }),
        lead('L2', { ownerId: 'u2' }),
        lead('L3', { ownerId: 'u9' }),
      ]),
    )
    repo.listTeamMemberIds.mockResolvedValue(ok(['u1', 'u2']))
    const byTeam = await run({ ...FILTERS, teamIds: ['t1'] })
    expect(repo.listTeamMemberIds).toHaveBeenCalledWith('w1', ['t1'])
    expect(row(byTeam.rows, 'B')).toMatchObject({ leads: 0, recipients: 1 })
  })

  it('narrows by customer status', async () => {
    repo.listCustomerStatusByLead.mockResolvedValue(
      ok(new Map([['L3', ['ACTIVE']]])),
    )
    const { rows } = await run({ ...FILTERS, customerStatus: ['ACTIVE'] })
    expect(row(rows, 'A')).toMatchObject({ leads: 0 })
    expect(row(rows, 'B')).toMatchObject({ leads: 1 })
  })

  it('passes campaign-level filters to the repository and restricts channels', async () => {
    await run({
      ...FILTERS,
      campaignIds: ['A'],
      productIds: ['p1'],
      channels: ['EMAIL'],
    })
    expect(repo.listCampaigns).toHaveBeenCalledWith('w1', {
      from: FILTERS.from,
      to: FILTERS.to,
      campaignIds: ['A'],
      productIds: ['p1'],
      channels: ['EMAIL'],
    })
    const { rows } = await run({ ...FILTERS, channels: ['EMAIL'] })
    expect(row(rows, 'B')).toMatchObject({ recipients: 0, sent: 0 })
    expect(row(rows, 'A')).toMatchObject({ recipients: 3 })
  })
})

describe('campaigns report edge cases', () => {
  it('returns zeroed KPIs and no rows when no campaign matches', async () => {
    repo.listCampaigns.mockResolvedValue(ok([]))
    const report = await run()
    expect(report.rows).toEqual([])
    expect(report.kpis.find((k) => k.key === 'campaigns')?.value).toBe(0)
    expect(report.kpis.find((k) => k.key === 'costPerLead')?.value).toBeNull()
    expect(repo.listRecipients).not.toHaveBeenCalled()
  })

  it('refuses a report that is too large to build', async () => {
    repo.countRecipients.mockResolvedValue(
      ok(CAMPAIGNS_REPORT_MAX_RECIPIENTS + 1),
    )
    const result = await buildCampaignsReport('w1', FILTERS, NOW)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('CRM_REPORT_TOO_LARGE')
    expect(repo.listRecipients).not.toHaveBeenCalled()
  })

  it('propagates repository failures', async () => {
    repo.listOpportunities.mockResolvedValue(err(forbidden('boom')))
    const result = await buildCampaignsReport('w1', FILTERS, NOW)
    expect(result.ok).toBe(false)
  })

  it('attributes a person converted from a lead to that lead', async () => {
    repo.listLeads.mockResolvedValue(
      ok([
        lead('L1', { temperature: 'HOT', convertedPersonId: 'P1' }),
        lead('L2'),
        lead('L3'),
      ]),
    )
    const { rows } = await run()
    // P1 is L1: its touch from A and the lead are one contact, so A has 1 lead
    expect(row(rows, 'A')).toMatchObject({ leads: 1 })
    const asked = repo.listOpportunities.mock.calls[0] as [
      string,
      string[],
      string[],
    ]
    expect(asked[2]).toContain('P1')
  })
})

describe('campaignsReport.run', () => {
  it('requires the CRM reports view permission', async () => {
    authz.assertModuleMember.mockResolvedValue(err(forbidden()))
    const result = await campaignsReport.run('w1', 'u1', FILTERS)
    expect(result.ok).toBe(false)
    expect(authz.assertModuleMember).toHaveBeenCalledWith('u1', 'w1', 'CRM', {
      resource: 'reports',
      action: 'VIEW',
    })
    expect(repo.listCampaigns).not.toHaveBeenCalled()
  })

  it('runs the report for an allowed member and documents the rule', async () => {
    authz.assertModuleMember.mockResolvedValue(ok({}))
    const result = await campaignsReport.run('w1', 'u1', FILTERS)
    expect(result.ok).toBe(true)
    expect(campaignsReport.id).toBe('campaigns')
    expect(campaignsReport.description).toContain('primeiro toque')
    expect(campaignsReport.description).toContain('90 dias')
  })
})
