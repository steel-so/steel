import { describe, expect, it } from 'vitest'
import type {
  CrmDashboardCampaign,
  CrmDashboardCharge,
  CrmDashboardContract,
  CrmDashboardCustomerHealth,
  CrmDashboardLead,
  CrmDashboardProposal,
  CrmDashboardQuota,
  CrmDashboardStageEvent,
} from '@/src/repositories/crm-dashboard-source.repository'
import {
  leadCycleFields,
  quotaPeriodStart,
  toCrmCampaignDashboardRow,
  toCrmChargeDashboardRow,
  toCrmContractDashboardRow,
  toCrmCustomerHealthDashboardRow,
  toCrmEmailCampaignDashboardRow,
  toCrmLeadDashboardRow,
  toCrmLeadStageEventDashboardRow,
  toCrmOpportunityDashboardRow,
  toCrmProposalDashboardRow,
  toCrmQuotaDashboardRows,
  wonByQuotaPeriod,
} from '../crm-dashboard-source.mapper'

const NOW = new Date('2026-10-10T12:00:00.000Z')
const d = (value: string) => new Date(value)
const dec = (value: number) => value as never

function proposal(over: Partial<CrmDashboardProposal> = {}) {
  return {
    id: 'p1',
    name: 'Proposta Acme',
    status: 'ACCEPTED',
    responsibleId: 'u1',
    validUntil: null,
    sentAt: d('2026-10-02T12:00:00.000Z'),
    acceptedAt: d('2026-10-05T12:00:00.000Z'),
    expiredAt: null,
    createdAt: d('2026-10-01T12:00:00.000Z'),
    responsible: { name: 'Ana' },
    company: { name: 'Acme' },
    contact: null,
    opportunity: { name: 'Negócio', amount: dec(900) },
    sections: [{ content: { type: 'PRODUCTS_PRICING', total: 1500 } }],
    views: [
      { createdAt: d('2026-10-02T12:00:00.000Z') },
      { createdAt: d('2026-10-03T12:00:00.000Z') },
    ],
    ...over,
  } as CrmDashboardProposal
}

describe('toCrmProposalDashboardRow', () => {
  it('derives acceptance, views and day counts', () => {
    const row = toCrmProposalDashboardRow(proposal(), NOW)
    expect(row).toMatchObject({
      status: 'Aceita',
      responsible: 'Ana',
      company: 'Acme',
      amount: 1500,
      isAccepted: true,
      acceptedPct: 100,
      viewCount: 2,
      isViewed: true,
      daysToSend: 1,
      daysToFirstView: 0,
      daysToAccept: 3,
      sentAt: '2026-10-02T12:00:00.000Z',
      firstViewedAt: '2026-10-02T12:00:00.000Z',
      lastViewedAt: '2026-10-03T12:00:00.000Z',
    })
  })

  it('falls back to the deal amount and flags open proposals about to expire', () => {
    const row = toCrmProposalDashboardRow(
      proposal({
        status: 'SENT',
        sections: [],
        acceptedAt: null,
        views: [],
        validUntil: d('2026-10-12T12:00:00.000Z'),
      }),
      NOW,
    )
    expect(row.amount).toBe(900)
    expect(row.isOpen).toBe(true)
    expect(row.acceptedPct).toBeNull()
    expect(row.daysToExpire).toBe(2)
    expect(row.isExpiringSoon).toBe(true)
    expect(row.daysToAccept).toBeNull()
  })

  it('counts from creation when the proposal has no sentAt', () => {
    const row = toCrmProposalDashboardRow(proposal({ sentAt: null }), NOW)
    expect(row.sentAt).toBeNull()
    expect(row.daysToSend).toBeNull()
    expect(row.daysToAccept).toBe(4)
  })

  it('scores rejected and expired proposals as 0', () => {
    expect(
      toCrmProposalDashboardRow(proposal({ status: 'EXPIRED' }), NOW)
        .acceptedPct,
    ).toBe(0)
  })
})

describe('toCrmContractDashboardRow', () => {
  const contract = (over: Partial<CrmDashboardContract> = {}) =>
    ({
      id: 'c1',
      name: 'Contrato',
      status: 'ACTIVE',
      ownerId: 'u1',
      value: dec(1000),
      startDate: d('2026-01-01T00:00:00.000Z'),
      endDate: d('2026-10-30T12:00:00.000Z'),
      autoRenews: true,
      renewalOpportunityId: null,
      renewalCreatedAt: null,
      createdAt: d('2026-01-01T00:00:00.000Z'),
      company: { name: 'Acme' },
      ...over,
    }) as CrmDashboardContract

  it('flags contracts ending within 30 days and resolves the owner', () => {
    const row = toCrmContractDashboardRow(
      contract(),
      new Map([['u1', 'Ana']]),
      NOW,
    )
    expect(row).toMatchObject({
      status: 'Ativo',
      owner: 'Ana',
      value: 1000,
      isActive: true,
      daysToEnd: 20,
      isExpiringSoon: true,
      renewedPct: null,
    })
  })

  it('takes the monthly value as the contract value, null without one', () => {
    const members = new Map<string, string>()
    expect(
      toCrmContractDashboardRow(contract(), members, NOW).monthlyValue,
    ).toBe(1000)
    expect(
      toCrmContractDashboardRow(contract({ value: null }), members, NOW)
        .monthlyValue,
    ).toBeNull()
  })

  it('scores renewed and expired contracts', () => {
    const members = new Map<string, string>()
    expect(
      toCrmContractDashboardRow(contract({ status: 'RENEWED' }), members, NOW)
        .renewedPct,
    ).toBe(100)
    const expired = toCrmContractDashboardRow(
      contract({ status: 'EXPIRED' }),
      members,
      NOW,
    )
    expect(expired.renewedPct).toBe(0)
    expect(expired.daysToEnd).toBeNull()
    expect(expired.owner).toBeNull()
  })
})

describe('toCrmChargeDashboardRow', () => {
  it('derives payment flags and days to pay', () => {
    const charge = {
      id: 'ch1',
      method: 'PIX',
      provider: 'abacatepay',
      status: 'PAID',
      amount: dec(500),
      paidAmount: dec(500),
      createdById: 'u1',
      expiresAt: d('2026-10-05T00:00:00.000Z'),
      paidAt: d('2026-10-03T00:00:00.000Z'),
      canceledAt: null,
      createdAt: d('2026-10-01T00:00:00.000Z'),
      proposal: { name: 'Proposta', company: { name: 'Acme' } },
    } as CrmDashboardCharge
    const row = toCrmChargeDashboardRow(charge, new Map([['u1', 'Ana']]))
    expect(row).toMatchObject({
      method: 'Pix',
      status: 'Paga',
      isPaid: true,
      paidPct: 100,
      daysToPay: 2,
      company: 'Acme',
      createdBy: 'Ana',
    })
    expect(
      toCrmChargeDashboardRow({ ...charge, status: 'EXPIRED' }, new Map())
        .paidPct,
    ).toBe(0)
  })
})

describe('quotas', () => {
  const quota = (over: Partial<CrmDashboardQuota> = {}) =>
    ({
      id: 'q1',
      ownerId: 'u1',
      period: 'MONTH',
      periodKey: '2026-10',
      targetAmount: dec(1000),
      owner: { name: 'Ana' },
      ...over,
    }) as CrmDashboardQuota

  it('parses period keys', () => {
    expect(quotaPeriodStart('MONTH', '2026-10')?.toISOString()).toBe(
      '2026-10-01T00:00:00.000Z',
    )
    expect(quotaPeriodStart('QUARTER', '2026-Q4')?.toISOString()).toBe(
      '2026-10-01T00:00:00.000Z',
    )
    expect(quotaPeriodStart('MONTH', 'x')).toBeNull()
  })

  it('sums the won deals of the owner in the period', () => {
    const won = wonByQuotaPeriod([
      { ownerId: 'u1', amount: dec(600), wonAt: d('2026-10-02T00:00:00.000Z') },
      { ownerId: 'u1', amount: dec(500), wonAt: d('2026-10-09T00:00:00.000Z') },
      { ownerId: 'u2', amount: dec(900), wonAt: d('2026-10-09T00:00:00.000Z') },
      { ownerId: null, amount: dec(1), wonAt: d('2026-10-09T00:00:00.000Z') },
    ])
    const [month, quarter] = [
      toCrmQuotaDashboardRows([quota()], won, NOW)[0],
      toCrmQuotaDashboardRows(
        [quota({ period: 'QUARTER', periodKey: '2026-Q4' })],
        won,
        NOW,
      )[0],
    ]
    expect(month).toMatchObject({
      owner: 'Ana',
      period: 'Mensal',
      target: 1000,
      achieved: 1100,
      wonCount: 2,
      remaining: 0,
      attainmentPct: 110,
      isMet: true,
      isCurrent: true,
    })
    expect(quarter.period).toBe('Trimestral')
    expect(quarter.achieved).toBe(1100)
  })

  it('has no attainment for a zero target and skips bad keys', () => {
    const rows = toCrmQuotaDashboardRows(
      [quota({ targetAmount: dec(0) }), quota({ id: 'q2', periodKey: 'bad' })],
      new Map(),
      NOW,
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].attainmentPct).toBeNull()
    expect(rows[0].isMet).toBe(false)
  })
})

describe('toCrmCustomerHealthDashboardRow', () => {
  it('derives health score, delta and level change', () => {
    const row = toCrmCustomerHealthDashboardRow(
      {
        id: 'h1',
        riskScore: 80,
        level: 'HIGH',
        previousScore: 50,
        previousLevel: 'MEDIUM',
        nextAction: { key: 'call', label: 'Ligar', detail: '' },
        computedAt: d('2026-10-10T00:00:00.000Z'),
        company: { name: 'Acme', accountOwnerId: 'u1' },
      } as CrmDashboardCustomerHealth,
      new Map([['u1', 'Ana']]),
    )
    expect(row).toMatchObject({
      kind: 'Cliente',
      healthScore: 20,
      level: 'Risco alto',
      isHighRisk: true,
      scoreDelta: 30,
      levelChanged: true,
      nextAction: 'Ligar',
      owner: 'Ana',
    })
  })
})

describe('campaign rows', () => {
  const campaign: CrmDashboardCampaign = {
    id: 'cm1',
    name: 'Black Friday',
    status: 'COMPLETED',
    whatsappEnabled: true,
    hasEmail: true,
    createdAt: d('2026-10-01T00:00:00.000Z'),
    scheduledAt: null,
    startedAt: d('2026-10-02T00:00:00.000Z'),
    completedAt: d('2026-10-03T00:00:00.000Z'),
  }

  it('computes rates from the recipient counters', () => {
    const row = toCrmCampaignDashboardRow(campaign, {
      campaignId: 'cm1',
      recipients: 100,
      emailSent: 90,
      emailDelivered: 80,
      emailOpened: 40,
      emailClicked: 8,
      emailBounced: 10,
      unsubscribed: 1,
      whatsappSent: 10,
      whatsappDelivered: 10,
      whatsappRead: 5,
      whatsappClicked: 1,
      whatsappReplied: 2,
      converted: 5,
    })
    expect(row).toMatchObject({
      kind: 'Multicanal',
      status: 'Concluída',
      emailOpenRate: 50,
      emailClickRate: 10,
      whatsappReadRate: 50,
      conversionRate: 5,
    })
  })

  it('has null rates without counters', () => {
    const row = toCrmCampaignDashboardRow(campaign, undefined)
    expect(row.recipients).toBe(0)
    expect(row.emailOpenRate).toBeNull()
  })

  it('maps the legacy e-mail campaign without tracking', () => {
    const row = toCrmEmailCampaignDashboardRow(
      { ...campaign, status: 'SENT', whatsappEnabled: false },
      { recipients: 20, sent: 18 },
    )
    expect(row).toMatchObject({
      kind: 'E-mail',
      status: 'Enviada',
      recipients: 20,
      emailSent: 18,
      emailOpened: null,
      hasWhatsapp: false,
    })
  })
})

function lead(over: Partial<CrmDashboardLead> = {}) {
  return {
    id: 'l1',
    workspaceId: 'ws1',
    name: 'Lead',
    emails: [],
    phones: [],
    stage: 'WON',
    score: 0,
    temperature: 'COLD',
    ownerId: 'u1',
    closedAt: d('2026-10-11T00:00:00.000Z'),
    createdAt: d('2026-10-01T00:00:00.000Z'),
    updatedAt: d('2026-10-01T00:00:00.000Z'),
    contactAttempts: [{ occurredAt: d('2026-10-01T02:10:00.000Z') }],
    proposals: [],
    documents: [],
    opportunities: [],
    ...over,
  } as unknown as CrmDashboardLead
}

describe('leadCycleFields', () => {
  it('computes the response time, the proposal and the cycle', () => {
    const fields = leadCycleFields(
      lead({
        proposals: [{ sentAt: d('2026-10-04T02:10:00.000Z') }],
      }),
    )
    expect(fields).toEqual({
      firstContactAt: '2026-10-01T02:10:00.000Z',
      minutesToFirstContact: 130,
      sellerResponseMinutes: 130,
      proposalSentAt: '2026-10-04T02:10:00.000Z',
      daysFirstContactToProposal: 3,
      daysProposalToClose: 6.9,
      cycleDays: 10,
      daysToClose: 10,
    })
  })

  it('uses the earliest proposal or document, also through the deals', () => {
    const fields = leadCycleFields(
      lead({
        proposals: [{ sentAt: d('2026-10-06T00:00:00.000Z') }],
        documents: [{ sentAt: d('2026-10-05T00:00:00.000Z') }],
        opportunities: [
          {
            proposals: [{ sentAt: d('2026-10-03T12:00:00.000Z') }],
            documents: [],
          },
          { proposals: [], documents: [] },
        ],
      } as Partial<CrmDashboardLead>),
    )
    expect(fields.proposalSentAt).toBe('2026-10-03T12:00:00.000Z')
  })

  it('leaves every duration null when there is nothing to measure', () => {
    const fields = leadCycleFields(
      lead({ contactAttempts: [], closedAt: null }),
    )
    expect(fields).toEqual({
      firstContactAt: null,
      minutesToFirstContact: null,
      sellerResponseMinutes: null,
      proposalSentAt: null,
      daysFirstContactToProposal: null,
      daysProposalToClose: null,
      cycleDays: null,
      daysToClose: null,
    })
  })

  it('has no proposal-to-close or first-contact span while open or untouched', () => {
    const open = leadCycleFields(
      lead({
        closedAt: null,
        proposals: [{ sentAt: d('2026-10-04T00:00:00.000Z') }],
      }),
    )
    expect(open.daysProposalToClose).toBeNull()
    expect(open.cycleDays).toBeNull()
    expect(open.daysFirstContactToProposal).toBe(2.9)

    const untouched = leadCycleFields(
      lead({
        contactAttempts: [],
        proposals: [{ sentAt: d('2026-10-04T00:00:00.000Z') }],
      }),
    )
    expect(untouched.daysFirstContactToProposal).toBeNull()
    expect(untouched.daysProposalToClose).toBe(7)
  })

  it('clamps a contact backdated before the lead to zero minutes', () => {
    const fields = leadCycleFields(
      lead({
        contactAttempts: [{ occurredAt: d('2026-09-30T00:00:00.000Z') }],
      }),
    )
    expect(fields.minutesToFirstContact).toBe(0)
  })
})

describe('toCrmLeadDashboardRow', () => {
  it('keeps the list fields and resolves the team of the owner', () => {
    const teams = new Map([['u1', 'Inside Sales']])
    const row = toCrmLeadDashboardRow(lead(), teams)
    expect(row).toMatchObject({
      id: 'l1',
      name: 'Lead',
      ownerId: 'u1',
      stage: 'WON',
      team: 'Inside Sales',
      minutesToFirstContact: 130,
    })
  })

  it('has no team without an owner or a membership', () => {
    const teams = new Map([['u1', 'Inside Sales']])
    expect(
      toCrmLeadDashboardRow(lead({ ownerId: null }), teams).team,
    ).toBeNull()
    expect(
      toCrmLeadDashboardRow(lead({ ownerId: 'u2' }), teams).team,
    ).toBeNull()
  })
})

describe('toCrmOpportunityDashboardRow', () => {
  const opportunity = (ownerId: string | null) =>
    ({
      id: 'o1',
      workspaceId: 'ws1',
      name: 'Deal',
      ownerId,
      createdAt: d('2026-10-01T00:00:00.000Z'),
      updatedAt: d('2026-10-01T00:00:00.000Z'),
    }) as never

  it('adds the team of the owner to the list row', () => {
    const teams = new Map([['u1', 'Field Sales']])
    expect(
      toCrmOpportunityDashboardRow(opportunity('u1'), teams),
    ).toMatchObject({ id: 'o1', ownerId: 'u1', team: 'Field Sales' })
    expect(
      toCrmOpportunityDashboardRow(opportunity(null), teams).team,
    ).toBeNull()
  })
})

describe('toCrmLeadStageEventDashboardRow', () => {
  const event = (over: Partial<CrmDashboardStageEvent> = {}) =>
    ({
      id: 'e1',
      leadId: 'l1',
      fromStage: 'QUALIFIED',
      toStage: 'PROPOSAL_SENT',
      mode: 'AUTOMATIC',
      source: 'whatsapp',
      actorId: 'u2',
      createdAt: d('2026-10-02T00:00:00.000Z'),
      actor: { name: 'Bia' },
      lead: { name: 'Lead', ownerId: 'u1' },
      ...over,
    }) as CrmDashboardStageEvent

  it('labels the stages and resolves owner, actor and team', () => {
    const row = toCrmLeadStageEventDashboardRow(
      event(),
      new Map([['u1', 'Ana']]),
      new Map([['u1', 'Inside Sales']]),
    )
    expect(row).toMatchObject({
      fromStage: 'Lead qualificado',
      toStage: 'Proposta enviada',
      toStageCode: 'PROPOSAL_SENT',
      mode: 'Automático',
      actor: 'Bia',
      owner: 'Ana',
      team: 'Inside Sales',
      createdAt: '2026-10-02T00:00:00.000Z',
    })
  })

  it('tolerates a lead without owner and an event without actor', () => {
    const row = toCrmLeadStageEventDashboardRow(
      event({
        actor: null,
        actorId: null,
        mode: 'MANUAL',
        lead: { name: 'Lead', ownerId: null },
      }),
      new Map(),
      new Map(),
    )
    expect(row).toMatchObject({
      mode: 'Manual',
      actor: null,
      owner: null,
      ownerId: null,
      team: null,
    })
  })
})

describe('product, company and campaign on the dashboard rows', () => {
  const teams = new Map<string, string>()

  it('lists the products of an opportunity once, with the inherited lead data', () => {
    const row = toCrmOpportunityDashboardRow(
      {
        id: 'o1',
        workspaceId: 'ws1',
        name: 'Deal',
        ownerId: null,
        createdAt: d('2026-10-01T00:00:00.000Z'),
        updatedAt: d('2026-10-01T00:00:00.000Z'),
        product: { name: 'Plano Pro' },
        lineItems: [{ name: 'Plano Pro' }, { name: 'Setup' }],
        company: { name: 'Acme' },
        lead: { campaign: 'Black Friday', channel: 'Site', segment: 'SaaS' },
      } as never,
      teams,
    )
    expect(row).toMatchObject({
      product: ['Plano Pro', 'Setup'],
      company: 'Acme',
      campaign: 'Black Friday',
      channel: 'Site',
      segment: 'SaaS',
    })
    expect(row).not.toHaveProperty('lineItems')
  })

  it('has empty values for an opportunity without product, company or lead', () => {
    const row = toCrmOpportunityDashboardRow(
      {
        id: 'o2',
        workspaceId: 'ws1',
        name: 'Deal',
        ownerId: null,
        createdAt: d('2026-10-01T00:00:00.000Z'),
        updatedAt: d('2026-10-01T00:00:00.000Z'),
        product: null,
        lineItems: [],
        company: null,
        lead: null,
      } as never,
      teams,
    )
    expect(row).toMatchObject({
      product: [],
      company: null,
      campaign: null,
      channel: null,
      segment: null,
    })
  })

  it('takes the products of a proposal and of a contract from their deal', () => {
    const deal = {
      product: null,
      lineItems: [{ name: 'Suporte 24h' }],
    }
    const proposalRow = toCrmProposalDashboardRow(
      {
        id: 'p1',
        name: 'P',
        status: 'DRAFT',
        responsibleId: 'u1',
        validUntil: null,
        sentAt: null,
        acceptedAt: null,
        expiredAt: null,
        createdAt: d('2026-10-01T12:00:00.000Z'),
        responsible: { name: 'Ana' },
        company: null,
        contact: null,
        opportunity: { name: 'Negócio', amount: dec(1), ...deal },
        sections: [],
        views: [],
      } as never,
      NOW,
    )
    expect(proposalRow.product).toEqual(['Suporte 24h'])
    const contractRow = toCrmContractDashboardRow(
      {
        id: 'c1',
        name: 'C',
        status: 'ACTIVE',
        ownerId: null,
        value: dec(1),
        startDate: d('2026-01-01T00:00:00.000Z'),
        endDate: d('2026-12-01T00:00:00.000Z'),
        autoRenews: false,
        renewalOpportunityId: null,
        renewalCreatedAt: null,
        createdAt: d('2026-01-01T00:00:00.000Z'),
        company: { name: 'Acme' },
        opportunity: deal,
      } as never,
      new Map(),
      NOW,
    )
    expect(contractRow.product).toEqual(['Suporte 24h'])
  })
})
