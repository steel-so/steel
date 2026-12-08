import { describe, expect, it, vi } from 'vitest'
import {
  hasLeadFilters,
  leadFilterWhere,
  loadSalesData,
  type SalesReportDb,
} from '../crm-reports/sales-performance/queries'
import type { ReportFilters } from '../crm-reports/types'

const d = (iso: string) => new Date(iso)
const NOW = d('2026-12-20T15:00:00Z')
const base: ReportFilters = {
  from: d('2026-12-01T03:00:00Z'),
  to: d('2027-01-01T03:00:00Z'),
}

type Calls = Record<string, ReturnType<typeof vi.fn>>

function fakeDb(rows: Record<string, unknown> = {}) {
  const calls: Calls = {}
  const model = (name: string) => {
    const handler = (method: string) => {
      const fn = vi.fn(async (args?: unknown) => {
        const value = rows[`${name}.${method}`]
        if (typeof value === 'function') return value(args) ?? []
        return value ?? []
      })
      calls[`${name}.${method}`] = fn
      return fn
    }
    return {
      findMany: handler('findMany'),
      groupBy: handler('groupBy'),
    }
  }
  const db = {
    crmLead: model('crmLead'),
    crmLeadContactAttempt: model('crmLeadContactAttempt'),
    crmLeadMeeting: model('crmLeadMeeting'),
    crmLeadStageEvent: model('crmLeadStageEvent'),
    crmProposal: model('crmProposal'),
    crmOpportunity: model('crmOpportunity'),
    crmCustomerContract: model('crmCustomerContract'),
    crmCampaignRecipient: model('crmCampaignRecipient'),
    crmCampaignConversion: model('crmCampaignConversion'),
    crmEmailMessage: model('crmEmailMessage'),
    document: model('document'),
    whatsAppContact: model('whatsAppContact'),
    whatsAppConversation: model('whatsAppConversation'),
    whatsAppMessage: model('whatsAppMessage'),
  }
  return { db: db as unknown as SalesReportDb, calls }
}

const where = (calls: Calls, name: string, index = 0) =>
  (
    calls[name].mock.calls[index] as unknown as [
      { where: Record<string, unknown> },
    ]
  )[0].where

describe('leadFilterWhere', () => {
  it('should be empty without lead-level filters', () => {
    expect(leadFilterWhere(base, null)).toEqual({})
    expect(hasLeadFilters(base)).toBe(false)
    expect(
      hasLeadFilters({ ...base, userIds: ['a'], channels: ['EMAIL'] }),
    ).toBe(false)
  })

  it('should map each filter to its lead column', () => {
    const filters: ReportFilters = {
      ...base,
      origins: ['WhatsApp'],
      segments: ['Saúde'],
      states: ['SP'],
      temperatures: ['HOT'],
      stages: ['PROPOSAL_SENT'],
      productIds: ['p1'],
    }

    expect(leadFilterWhere(filters, ['l1'])).toEqual({
      source: { in: ['WhatsApp'] },
      segment: { in: ['Saúde'] },
      state: { in: ['SP'] },
      temperature: { in: ['HOT'] },
      stage: { in: ['PROPOSAL_SENT'] },
      interestProducts: { some: { productId: { in: ['p1'] } } },
      id: { in: ['l1'] },
    })
    expect(hasLeadFilters(filters)).toBe(true)
  })
})

describe('loadSalesData', () => {
  it('should scope every query to the workspace, the window and the visible users', async () => {
    const { db, calls } = fakeDb()

    await loadSalesData(db, {
      workspaceId: 'ws1',
      filters: { ...base, origins: ['Indicação'] },
      userIds: ['u1'],
      now: NOW,
    })

    expect(where(calls, 'crmLead.findMany', 0)).toMatchObject({
      workspaceId: 'ws1',
      deletedAt: null,
      ownerId: { in: ['u1'] },
      source: { in: ['Indicação'] },
      createdAt: { gte: base.from, lt: base.to },
    })
    expect(where(calls, 'crmLeadContactAttempt.groupBy')).toMatchObject({
      workspaceId: 'ws1',
      createdById: { in: ['u1'] },
      occurredAt: { gte: base.from, lt: base.to },
      lead: { source: { in: ['Indicação'] } },
    })
    expect(where(calls, 'crmOpportunity.findMany')).toMatchObject({
      ownerId: { in: ['u1'] },
      wonAt: { gte: base.from, lt: base.to },
      lead: { source: { in: ['Indicação'] } },
    })
    expect(where(calls, 'crmCustomerContract.findMany')).toMatchObject({
      status: 'ACTIVE',
      customer: { status: { in: ['ACTIVE'] }, accountOwnerId: { in: ['u1'] } },
    })
  })

  it('should not restrict by user when everyone is in view', async () => {
    const { db, calls } = fakeDb()

    await loadSalesData(db, {
      workspaceId: 'ws1',
      filters: base,
      userIds: null,
      now: NOW,
    })

    expect(where(calls, 'crmLead.findMany', 0)).not.toHaveProperty('ownerId')
    expect(where(calls, 'crmLeadMeeting.groupBy')).not.toHaveProperty(
      'createdById',
    )
    expect(where(calls, 'crmOpportunity.findMany')).not.toHaveProperty('lead')
  })

  it('should count meetings only up to now and filter attempts by channel', async () => {
    const { db, calls } = fakeDb()

    await loadSalesData(db, {
      workspaceId: 'ws1',
      filters: { ...base, channels: ['WHATSAPP'] },
      userIds: null,
      now: NOW,
    })

    expect(where(calls, 'crmLeadMeeting.groupBy')).toMatchObject({
      scheduledAt: { gte: base.from, lt: NOW },
    })
    expect(where(calls, 'crmLeadContactAttempt.groupBy')).toMatchObject({
      channel: { in: ['WHATSAPP'] },
    })
  })

  it('should resolve the campaign filter to the leads of the campaign', async () => {
    const { db, calls } = fakeDb({
      'crmCampaignRecipient.findMany': [{ leadId: 'l1' }],
      'crmCampaignConversion.findMany': [{ leadId: 'l1' }, { leadId: 'l2' }],
    })

    await loadSalesData(db, {
      workspaceId: 'ws1',
      filters: { ...base, campaignIds: ['c1'] },
      userIds: null,
      now: NOW,
    })

    expect(where(calls, 'crmLead.findMany', 0)).toMatchObject({
      id: { in: ['l1', 'l2'] },
    })
  })

  it('should filter opportunities by product on the deal or its items', async () => {
    const { db, calls } = fakeDb()

    await loadSalesData(db, {
      workspaceId: 'ws1',
      filters: { ...base, productIds: ['p1'] },
      userIds: null,
      now: NOW,
    })

    expect(where(calls, 'crmOpportunity.findMany')).toMatchObject({
      OR: [
        { productId: { in: ['p1'] } },
        { lineItems: { some: { productId: { in: ['p1'] } } } },
      ],
    })
    expect(where(calls, 'crmCustomerContract.findMany')).toMatchObject({
      productId: { in: ['p1'] },
    })
  })

  it('should let the customer status filter pick the contracts', async () => {
    const { db, calls } = fakeDb()

    await loadSalesData(db, {
      workspaceId: 'ws1',
      filters: { ...base, customerStatus: ['INACTIVE'] },
      userIds: null,
      now: NOW,
    })

    expect(where(calls, 'crmCustomerContract.findMany')).toMatchObject({
      customer: { status: { in: ['INACTIVE'] } },
    })
  })

  it('should turn won leads into sales and closed leads into cycle rows', async () => {
    const { db } = fakeDb({
      'crmLead.findMany': [
        {
          id: 'l1',
          ownerId: 'u1',
          createdAt: d('2026-12-01T10:00:00Z'),
          closedAt: d('2026-12-10T10:00:00Z'),
          closeResult: 'WON',
          closedAmount: '1200',
          billingType: 'YEARLY',
          phones: [],
          convertedPersonId: null,
        },
        {
          id: 'l2',
          ownerId: 'u1',
          createdAt: d('2026-12-02T10:00:00Z'),
          closedAt: d('2026-12-03T10:00:00Z'),
          closeResult: 'LOST',
          closedAmount: null,
          billingType: null,
          phones: [],
          convertedPersonId: null,
        },
      ],
    })

    const data = await loadSalesData(db, {
      workspaceId: 'ws1',
      filters: base,
      userIds: null,
      now: NOW,
    })

    expect(data.closed.map((lead) => [lead.id, lead.result])).toEqual([
      ['l1', 'WON'],
      ['l2', 'LOST'],
    ])
    expect(data.sales).toEqual([
      {
        ownerId: 'u1',
        amount: 1200,
        monthlyRecurring: 100,
        at: d('2026-12-10T10:00:00Z'),
      },
    ])
  })

  it('should not count again an opportunity that came from a lead already won', async () => {
    const { db } = fakeDb({
      'crmOpportunity.findMany': [
        {
          ownerId: 'u1',
          amount: '500',
          wonAt: d('2026-12-05T10:00:00Z'),
          lead: { closeResult: 'WON' },
          lineItems: [],
        },
        {
          ownerId: 'u2',
          amount: null,
          wonAt: d('2026-12-06T10:00:00Z'),
          lead: null,
          lineItems: [
            { total: '300', billingType: 'MONTHLY' },
            { total: '1200', billingType: 'YEARLY' },
            { total: '50', billingType: 'ONE_TIME' },
          ],
        },
      ],
    })

    const data = await loadSalesData(db, {
      workspaceId: 'ws1',
      filters: base,
      userIds: null,
      now: NOW,
    })

    expect(data.sales).toEqual([
      {
        ownerId: 'u2',
        amount: 1550,
        monthlyRecurring: 400,
        at: d('2026-12-06T10:00:00Z'),
      },
    ])
  })

  it('should add the recurring value of the active contracts, yearly divided by twelve', async () => {
    const { db } = fakeDb({
      'crmCustomerContract.findMany': [
        { value: '100', billingType: 'MONTHLY' },
        { value: '1200', billingType: 'YEARLY' },
      ],
    })

    const data = await loadSalesData(db, {
      workspaceId: 'ws1',
      filters: base,
      userIds: null,
      now: NOW,
    })

    expect(data.contractMonthly).toEqual([100, 100])
  })

  it('should merge attempts, meetings and proposals per user, counting a migrated proposal once', async () => {
    const { db } = fakeDb({
      'crmLeadContactAttempt.groupBy': [
        { createdById: 'u1', leadId: 'l1', _count: { _all: 3 } },
        { createdById: 'u1', leadId: 'l2', _count: { _all: 1 } },
      ],
      'crmLeadMeeting.groupBy': [
        { createdById: 'u1', leadId: 'l1', _count: { _all: 1 } },
      ],
      'document.groupBy': [
        { ownerId: 'u1', leadId: 'l3', _count: { _all: 2 } },
        { ownerId: 'u2', leadId: null, _count: { _all: 1 } },
      ],
      'crmProposal.findMany': [
        { id: 'p-old', responsibleId: 'u1', leadId: 'l4' },
        { id: 'p-migrated', responsibleId: 'u1', leadId: 'l5' },
      ],
    })
    db.document.findMany = vi.fn(async (args: unknown) => {
      const legacy = (args as { where: { legacyProposalId?: unknown } }).where
        .legacyProposalId
      return legacy ? [{ legacyProposalId: 'p-migrated' }] : []
    }) as never

    const data = await loadSalesData(db, {
      workspaceId: 'ws1',
      filters: base,
      userIds: null,
      now: NOW,
    })

    const u1 = data.activity.find((row) => row.userId === 'u1')
    expect(u1).toMatchObject({ contacts: 4, meetings: 1, proposals: 3 })
    expect([...(u1?.workedLeadIds ?? [])].sort()).toEqual([
      'l1',
      'l2',
      'l3',
      'l4',
    ])
    expect(data.activity.find((row) => row.userId === 'u2')).toMatchObject({
      proposals: 1,
      workedLeadIds: [],
    })
  })

  it('should take the first contact, the first proposal and the stage events of the cohort', async () => {
    const { db } = fakeDb({
      'crmLead.findMany': [
        {
          id: 'l1',
          stage: 'PROPOSAL_SENT',
          createdAt: d('2026-12-02T10:00:00Z'),
          phones: [],
          convertedPersonId: null,
        },
      ],
      'crmLeadContactAttempt.groupBy': (args: { by: string[] }) =>
        args.by.includes('createdById')
          ? []
          : [{ leadId: 'l1', _min: { occurredAt: d('2026-12-02T11:00:00Z') } }],
      'document.groupBy': (args: { by: string[] }) =>
        args.by.includes('ownerId')
          ? []
          : [{ leadId: 'l1', _min: { sentAt: d('2026-12-05T10:00:00Z') } }],
      'crmProposal.groupBy': [
        { leadId: 'l1', _min: { sentAt: d('2026-12-04T10:00:00Z') } },
      ],
      'crmLeadStageEvent.findMany': [
        {
          leadId: 'l1',
          fromStage: 'RECEIVED',
          toStage: 'PROPOSAL_SENT',
          createdAt: d('2026-12-04T10:00:00Z'),
        },
      ],
    })

    const data = await loadSalesData(db, {
      workspaceId: 'ws1',
      filters: base,
      userIds: null,
      now: NOW,
    })

    expect(data.cohort).toEqual([
      {
        id: 'l1',
        stage: 'PROPOSAL_SENT',
        createdAt: d('2026-12-02T10:00:00Z'),
        firstContactAt: d('2026-12-02T11:00:00Z'),
        firstProposalAt: d('2026-12-04T10:00:00Z'),
      },
    ])
    expect(data.stageEvents).toHaveLength(1)
  })

  it('should read reply times from whatsapp and e-mail, crediting the human author', async () => {
    const { db, calls } = fakeDb({
      'crmLead.findMany': [
        { id: 'l1', phones: ['11987654321'], convertedPersonId: 'person1' },
      ],
      'whatsAppContact.findMany': [{ id: 'c1' }],
      'whatsAppConversation.findMany': [
        {
          id: 'conv1',
          assignedUserId: 'u1',
          firstInboundAt: d('2026-12-02T10:00:00Z'),
          firstResponseAt: d('2026-12-02T10:05:00Z'),
        },
      ],
      'whatsAppMessage.findMany': [
        {
          conversationId: 'conv1',
          direction: 'IN',
          createdAt: d('2026-12-02T10:00:00Z'),
          senderUserId: null,
          sentByAi: false,
        },
        {
          conversationId: 'conv1',
          direction: 'OUT',
          createdAt: d('2026-12-02T10:05:00Z'),
          senderUserId: 'u1',
          sentByAi: false,
        },
        {
          conversationId: 'conv1',
          direction: 'IN',
          createdAt: d('2026-12-02T10:15:00Z'),
          senderUserId: null,
          sentByAi: false,
        },
      ],
      'crmEmailMessage.findMany': [
        {
          personId: 'person1',
          direction: 'OUTBOUND',
          sentAt: d('2026-12-03T10:00:00Z'),
          createdById: 'u1',
        },
        {
          personId: 'person1',
          direction: 'INBOUND',
          sentAt: d('2026-12-03T12:00:00Z'),
          createdById: 'u1',
        },
      ],
    })

    const data = await loadSalesData(db, {
      workspaceId: 'ws1',
      filters: base,
      userIds: null,
      now: NOW,
    })

    expect(data.replies.firstResponses).toEqual([300])
    expect(data.replies.agentReplies).toEqual([{ userId: 'u1', seconds: 300 }])
    expect([...data.replies.leadReplies].sort((a, b) => a - b)).toEqual([
      600, 7200,
    ])
    const waIds = where(calls, 'whatsAppContact.findMany').waId as {
      in: string[]
    }
    expect(waIds.in).toEqual(
      expect.arrayContaining(['5511987654321', '551187654321']),
    )
  })

  it('should skip the channel the filter leaves out', async () => {
    const { db, calls } = fakeDb({
      'crmLead.findMany': [
        { id: 'l1', phones: ['11987654321'], convertedPersonId: 'p1' },
      ],
    })

    await loadSalesData(db, {
      workspaceId: 'ws1',
      filters: { ...base, channels: ['EMAIL'] },
      userIds: null,
      now: NOW,
    })

    expect(calls['whatsAppContact.findMany'].mock.calls).toHaveLength(0)
    expect(calls['crmEmailMessage.findMany'].mock.calls).toHaveLength(1)
  })

  it('should keep only the replies written by users in view', async () => {
    const { db } = fakeDb({
      'crmLead.findMany': [
        { id: 'l1', phones: ['11987654321'], convertedPersonId: null },
      ],
      'whatsAppContact.findMany': [{ id: 'c1' }],
      'whatsAppConversation.findMany': [
        {
          id: 'conv1',
          assignedUserId: 'u2',
          firstInboundAt: null,
          firstResponseAt: null,
        },
      ],
      'whatsAppMessage.findMany': [
        {
          conversationId: 'conv1',
          direction: 'IN',
          createdAt: d('2026-12-02T10:00:00Z'),
          senderUserId: null,
          sentByAi: false,
        },
        {
          conversationId: 'conv1',
          direction: 'OUT',
          createdAt: d('2026-12-02T10:01:00Z'),
          senderUserId: 'u2',
          sentByAi: false,
        },
      ],
    })

    const data = await loadSalesData(db, {
      workspaceId: 'ws1',
      filters: base,
      userIds: ['u1'],
      now: NOW,
    })

    expect(data.replies.agentReplies).toEqual([])
  })

  it('should flag the datasets that hit a cap', async () => {
    const leads = Array.from({ length: 10_000 }, (_, index) => ({
      id: `l${index}`,
      stage: 'RECEIVED',
      createdAt: d('2026-12-02T10:00:00Z'),
      phones: [],
      convertedPersonId: null,
      ownerId: null,
      closedAt: null,
      closeResult: null,
    }))
    const { db } = fakeDb({ 'crmLead.findMany': leads })

    const data = await loadSalesData(db, {
      workspaceId: 'ws1',
      filters: base,
      userIds: null,
      now: NOW,
    })

    expect(data.truncated).toEqual(
      expect.arrayContaining(['leads', 'closedLeads', 'replyLeads']),
    )
  })
})
