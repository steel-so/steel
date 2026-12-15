import type { CrmTimelineEvent } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'
import { TIMELINE_SOURCES } from '@/src/lib/crm-timeline/registry'
import { resolveScope } from '@/src/lib/crm-timeline/scope'
import {
  contractSource,
  documentEventSource,
  opportunitySource,
  proposalPresentationSource,
  proposalSource,
  proposalViewSource,
} from '@/src/lib/crm-timeline/sources/commercial'
import {
  emailOptOutSource,
  mergeUndoSource,
  whatsappBlockSource,
} from '@/src/lib/crm-timeline/sources/comms'
import {
  emailMessageSource,
  whatsappConversationSource,
} from '@/src/lib/crm-timeline/sources/conversation'
import {
  eventRowToEntry,
  eventTableSource,
} from '@/src/lib/crm-timeline/sources/event-table'
import {
  cadenceSource,
  formSubmissionSource,
  leadCaptureSource,
  leadClosingSource,
  leadContactSource,
  leadIntentSignalSource,
  leadScoreSource,
} from '@/src/lib/crm-timeline/sources/lead'
import { leadStageEventSource } from '@/src/lib/crm-timeline/sources/lead-stage'
import {
  broadcastSource,
  campaignConversionSource,
  campaignRecipientSource,
  emailCampaignRecipientSource,
  mailingListSource,
  newsletterSource,
} from '@/src/lib/crm-timeline/sources/marketing'
import type { SourceQuery } from '@/src/lib/crm-timeline/sources/shared'
import type { TimelineScope } from '@/src/lib/crm-timeline/types'
import { TIMELINE_CATEGORIES } from '@/src/lib/crm-timeline/types'

const Q: SourceQuery = { limit: 50 }
const d = (iso: string) => new Date(iso)

function scope(over: Partial<TimelineScope> = {}): TimelineScope {
  return {
    workspaceId: 'w1',
    entityType: 'LEAD',
    entityId: 'l1',
    leadIds: ['l1'],
    personIds: ['p1'],
    companyIds: ['c1'],
    opportunityIds: ['o1'],
    emails: ['jane@acme.com'],
    waIds: ['5511999990000'],
    ...over,
  }
}

/** A db whose listed delegates answer `findMany` with the given rows. */
function fakeDb(rows: Record<string, unknown[]>) {
  const db: Record<string, unknown> = {}
  for (const [name, list] of Object.entries(rows)) {
    db[name] = {
      findMany: vi.fn(async () => list),
      findFirst: vi.fn(async () => list[0] ?? null),
    }
  }
  return db as never
}

describe('registry', () => {
  it('covers the 14 categories with at least one source each', () => {
    const covered = new Set(TIMELINE_SOURCES.flatMap((s) => s.categories))
    for (const category of TIMELINE_CATEGORIES) {
      expect(covered.has(category)).toBe(true)
    }
  })

  it('has unique source ids', () => {
    const ids = TIMELINE_SOURCES.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('lead sources', () => {
  it('capture: origin, channel and creator', async () => {
    const db = fakeDb({
      crmLead: [
        {
          id: 'l1',
          source: 'google-ads',
          channel: 'Site',
          externalSource: null,
          createdById: 'u1',
          createdAt: d('2026-12-01T12:00:00Z'),
        },
      ],
    })
    const [entry] = await leadCaptureSource.fetch(db, scope(), Q)
    expect(entry).toMatchObject({
      category: 'CAPTURE',
      summary: 'Lead captado via Site',
      actorId: 'u1',
      origin: 'USER',
      after: { source: 'google-ads', channel: 'Site' },
    })
  })

  it('capture: an imported lead has no human actor', async () => {
    const db = fakeDb({
      crmLead: [
        {
          id: 'l1',
          source: null,
          channel: null,
          externalSource: 'apollo',
          createdById: 'u1',
          createdAt: d('2026-12-01T12:00:00Z'),
        },
      ],
    })
    const [entry] = await leadCaptureSource.fetch(db, scope(), Q)
    expect(entry).toMatchObject({ origin: 'IMPORT', actorId: null })
  })

  it('form submissions point at the form', async () => {
    const db = fakeDb({
      crmFormSubmission: [
        {
          id: 'fs1',
          formId: 'f1',
          referrer: 'https://site.com',
          createdAt: d('2026-12-01T12:00:00Z'),
          form: { name: 'Contato' },
        },
      ],
    })
    const [entry] = await formSubmissionSource.fetch(db, scope(), Q)
    expect(entry).toMatchObject({
      category: 'CAPTURE',
      origin: 'WEBHOOK',
      source: 'form:f1',
      link: { type: 'FORM', id: 'f1' },
    })
  })

  it('contact attempts and meetings are human conversations', async () => {
    const db = fakeDb({
      crmLeadContactAttempt: [
        {
          id: 'a1',
          channel: 'PHONE',
          outcome: 'REACHED',
          contactedWith: 'Jane',
          occurredAt: d('2026-12-02T12:00:00Z'),
          note: 'Pediu proposta',
          createdById: 'u2',
        },
      ],
      crmLeadMeeting: [
        {
          id: 'm1',
          format: 'ONLINE',
          scheduledAt: d('2026-12-03T12:00:00Z'),
          identifiedNeed: 'Telefonia',
          createdById: 'u2',
        },
      ],
    })
    const entries = await leadContactSource.fetch(db, scope(), Q)
    expect(entries.map((e) => e.action)).toEqual([
      'contact.reached',
      'meeting.registered',
    ])
    expect(entries[0].snippet).toBe('Pediu proposta')
  })

  it('shows intent signals in Conversas by label only, never the message text', async () => {
    const db = fakeDb({
      crmLeadSignal: [
        {
          id: 's1',
          kind: 'commercial_refusal',
          source: 'ai',
          createdAt: d('2026-12-14T21:10:00Z'),
          excerpt: 'texto secreto',
        },
        {
          id: 's2',
          kind: 'price_requested',
          source: 'whatsapp',
          createdAt: d('2026-12-14T20:00:00Z'),
        },
      ],
    })
    const entries = await leadIntentSignalSource.fetch(db, scope(), Q)
    expect(entries.map((e) => [e.category, e.action, e.summary])).toEqual([
      ['CONVERSATION', 'intent.refusal', 'Recusa comercial'],
      ['CONVERSATION', 'intent.detected', 'Solicitação de preço'],
    ])
    expect(JSON.stringify(entries)).not.toContain('secreto')
    expect(entries[0].snippet).toBeUndefined()
  })

  it('explains an automatic loss by commercial refusal in the stage entry', async () => {
    const db = fakeDb({
      crmLeadStageEvent: [
        {
          id: 'st1',
          fromStage: 'QUALIFIED',
          toStage: 'LOST',
          mode: 'AUTOMATIC',
          event: 'SALE_LOST',
          source: 'commercial_refusal',
          actorId: null,
          revertedAt: null,
          revertedById: null,
          createdAt: d('2026-12-14T21:11:00Z'),
        },
      ],
    })
    const [entry] = await leadStageEventSource.fetch(db, scope(), Q)
    expect(entry.category).toBe('SALE_WON_LOST')
    expect(entry.summary).toContain('recusa comercial detectada no WhatsApp')
  })

  it('labels a freshly opened chat as an open conversation, not a miss', async () => {
    const db = fakeDb({
      crmLeadMeeting: [],
      crmLeadContactAttempt: [
        {
          id: 'a2',
          channel: 'WHATSAPP',
          outcome: 'ATTEMPTED',
          contactedWith: '+5511988887777',
          occurredAt: d('2026-12-01T12:00:00Z'),
          note: 'Conversa aberta conv1',
          createdById: 'u2',
        },
        {
          id: 'a3',
          channel: 'WHATSAPP',
          outcome: 'ATTEMPTED',
          contactedWith: '+5511988887777',
          occurredAt: d('2026-12-01T11:00:00Z'),
          note: 'Bloqueada: contato bloqueado',
          createdById: 'u2',
        },
      ],
    })
    const entries = await leadContactSource.fetch(db, scope(), Q)
    expect(entries.map((e) => e.summary)).toEqual([
      'WhatsApp com +5511988887777: conversa aberta',
      'WhatsApp com +5511988887777: bloqueada',
    ])
  })

  it('score: rebuilds the running total (before/after)', async () => {
    const db = fakeDb({
      crmLeadScoreEvent: [
        {
          id: 'e1',
          leadId: 'l1',
          ruleId: 'r1',
          points: 10,
          createdAt: d('2026-12-01T10:00:00Z'),
        },
        {
          id: 'e2',
          leadId: 'l1',
          ruleId: 'r1',
          points: 5,
          createdAt: d('2026-12-02T10:00:00Z'),
        },
      ],
      crmLeadScoringRule: [
        { id: 'r1', field: 'email', operator: 'is_not_empty', value: null },
      ],
    })
    const entries = await leadScoreSource.fetch(db, scope(), Q)
    expect(entries).toHaveLength(2)
    expect(entries[1]).toMatchObject({
      category: 'SCORE_CHANGE',
      before: { score: 10 },
      after: { score: 15 },
      origin: 'AUTOMATION',
    })
  })

  it('score: totals include events before the window', async () => {
    const db = fakeDb({
      crmLeadScoreEvent: [
        {
          id: 'e1',
          leadId: 'l1',
          ruleId: 'r1',
          points: 10,
          createdAt: d('2026-12-01T10:00:00Z'),
        },
        {
          id: 'e2',
          leadId: 'l1',
          ruleId: 'r1',
          points: 5,
          createdAt: d('2026-12-05T10:00:00Z'),
        },
      ],
      crmLeadScoringRule: [],
    })
    const entries = await leadScoreSource.fetch(db, scope(), {
      ...Q,
      from: d('2026-12-03T00:00:00Z'),
    })
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      before: { score: 10 },
      after: { score: 15 },
    })
  })

  it('closing: a lost deal with the reason, the reopening and the undone loss', async () => {
    const db = fakeDb({
      crmLead: [
        {
          id: 'l1',
          closeResult: 'LOST',
          closedAt: d('2026-12-04T10:00:00Z'),
          lostReason: 'Preço',
          lostNote: null,
          closedAmount: null,
          updatedById: 'u1',
        },
      ],
      crmLeadReopening: [
        {
          id: 'r1',
          toStage: 'IN_CONTACT',
          reason: 'Voltou a responder',
          previousLostReason: 'Sem orçamento',
          previousLostNote: null,
          previousClosedAt: d('2026-11-20T10:00:00Z'),
          createdAt: d('2026-12-01T10:00:00Z'),
          reopenedById: 'u3',
        },
      ],
      crmLeadQualification: [],
    })
    const entries = await leadClosingSource.fetch(db, scope(), Q)
    expect(entries.map((e) => [e.category, e.action, e.summary])).toEqual([
      ['SALE_WON_LOST', 'lead.lost', 'Venda perdida: Preço'],
      ['SALE_WON_LOST', 'lead.lost', 'Venda perdida: Sem orçamento'],
      ['COMMERCIAL_MOVE', 'lead.reopened', 'Lead reaberto'],
    ])
    expect(entries[2]).toMatchObject({
      actorId: 'u3',
      before: { stage: 'LOST', lostReason: 'Sem orçamento' },
      after: { stage: 'IN_CONTACT' },
    })
  })

  it('cadence: stops are cancellations, replies are replies', async () => {
    const db = fakeDb({
      crmCadenceEnrollment: [
        {
          id: 'c1',
          cadenceId: 'cd1',
          status: 'STOPPED',
          stopReason: 'MANUAL',
          finishedAt: d('2026-12-02T10:00:00Z'),
          cadence: { name: 'Boas-vindas' },
        },
        {
          id: 'c2',
          cadenceId: 'cd1',
          status: 'REPLIED',
          stopReason: 'REPLIED',
          finishedAt: d('2026-12-03T10:00:00Z'),
          cadence: { name: 'Boas-vindas' },
        },
      ],
    })
    const entries = await cadenceSource.fetch(db, scope(), Q)
    expect(entries.map((e) => e.category)).toEqual([
      'CANCELLATION',
      'CLICK_REPLY',
    ])
    expect(entries[0].actorLabel).toBe('Automação Boas-vindas')
  })
})

describe('marketing sources', () => {
  const recipient = {
    id: 'cr1',
    emailSentAt: d('2026-12-01T10:00:00Z'),
    emailOpenedAt: d('2026-12-01T11:00:00Z'),
    emailClickedAt: d('2026-12-01T12:00:00Z'),
    whatsappSentAt: null,
    whatsappReadAt: null,
    whatsappClickedAt: null,
    whatsappRepliedAt: d('2026-12-01T13:00:00Z'),
    unsubscribedAt: null,
    conversationId: 'conv1',
    emailStatus: 'SENT',
    whatsappStatus: 'NONE',
    campaign: {
      id: 'camp1',
      name: 'Black Friday',
      status: 'COMPLETED',
      updatedAt: d('2026-12-02T00:00:00Z'),
    },
  }

  it('campaign recipients: received, opened, clicked and replied', async () => {
    const db = fakeDb({ crmCampaignRecipient: [recipient] })
    const entries = await campaignRecipientSource.fetch(db, scope(), Q)
    expect(entries.map((e) => [e.category, e.action])).toEqual([
      ['CAMPAIGN_RECEIVED', 'campaign.email_received'],
      ['CONTENT_ACCESSED', 'campaign.email_opened'],
      ['CLICK_REPLY', 'campaign.email_clicked'],
      ['CLICK_REPLY', 'campaign.whatsapp_replied'],
    ])
    expect(entries[3].link).toMatchObject({ type: 'CONVERSATION', id: 'conv1' })
    expect(entries[0].actorLabel).toBe('Automação Black Friday')
  })

  it('campaign recipients: honors the window per entry', async () => {
    const db = fakeDb({ crmCampaignRecipient: [recipient] })
    const entries = await campaignRecipientSource.fetch(db, scope(), {
      ...Q,
      from: d('2026-12-01T11:30:00Z'),
    })
    expect(entries.map((e) => e.action)).toEqual([
      'campaign.email_clicked',
      'campaign.whatsapp_replied',
    ])
  })

  it('campaign recipients: a pending send of a canceled campaign', async () => {
    const db = fakeDb({
      crmCampaignRecipient: [
        {
          ...recipient,
          emailSentAt: null,
          emailOpenedAt: null,
          emailClickedAt: null,
          whatsappRepliedAt: null,
          emailStatus: 'PENDING',
          campaign: { ...recipient.campaign, status: 'CANCELED' },
        },
      ],
    })
    const entries = await campaignRecipientSource.fetch(db, scope(), Q)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      category: 'CANCELLATION',
      action: 'campaign.send_canceled',
    })
  })

  it('e-mail campaigns, broadcasts, conversions and lists', async () => {
    const db = fakeDb({
      crmEmailCampaignRecipient: [
        {
          id: 'x1',
          sentAt: d('2026-12-01T10:00:00Z'),
          campaign: { id: 'ec1', subject: 'Olá' },
        },
      ],
      whatsAppBroadcastRecipient: [
        {
          id: 'b1',
          sentAt: d('2026-12-02T10:00:00Z'),
          broadcastList: { id: 'bl1', name: 'Promo' },
        },
      ],
      crmCampaignConversion: [
        {
          id: 'cv1',
          kind: 'SITE_VIEW',
          createdAt: d('2026-12-03T10:00:00Z'),
          siteId: 's1',
          campaign: { id: 'camp1', name: 'BF' },
        },
        {
          id: 'cv2',
          kind: 'FORM_SUBMISSION',
          createdAt: d('2026-12-04T10:00:00Z'),
          siteId: null,
          campaign: { id: 'camp1', name: 'BF' },
        },
      ],
      crmMailingListMember: [
        {
          id: 'm1',
          createdAt: d('2026-12-05T10:00:00Z'),
          mailingList: { id: 'ml1', name: 'Clientes' },
        },
      ],
    })
    expect(
      (await emailCampaignRecipientSource.fetch(db, scope(), Q))[0],
    ).toMatchObject({
      category: 'CAMPAIGN_RECEIVED',
      summary: 'Recebeu o e-mail "Olá"',
    })
    expect((await broadcastSource.fetch(db, scope(), Q))[0]).toMatchObject({
      category: 'CAMPAIGN_RECEIVED',
      source: 'broadcast:bl1',
    })
    const conversions = await campaignConversionSource.fetch(db, scope(), Q)
    expect(conversions.map((e) => e.action)).toEqual([
      'page.viewed',
      'form.submitted',
    ])
    const [member] = await mailingListSource.fetch(db, scope(), Q)
    expect(member).toMatchObject({
      category: 'LIST_MEMBERSHIP',
      action: 'list.added',
      dedupeKey: 'LIST_ADDED:m1',
    })
  })

  it('newsletter: subscription, edition received/opened, click and unsubscribe', async () => {
    const db = fakeDb({
      crmNewsletterSubscriber: [
        {
          id: 'sub1',
          source: 'FORM',
          sourceRef: 'f1',
          createdAt: d('2026-11-01T10:00:00Z'),
          consentAt: d('2026-11-01T10:00:00Z'),
          unsubscribedAt: d('2026-12-09T10:00:00Z'),
          unsubscribeReason: 'Muitos e-mails',
          newsletter: { id: 'nl1', name: 'Steel News' },
        },
      ],
      crmNewsletterIssueRecipient: [
        {
          id: 'd1',
          sentAt: d('2026-12-01T10:00:00Z'),
          openedAt: d('2026-12-01T11:00:00Z'),
          issue: { id: 'i1', subject: 'Edição 1', newsletterId: 'nl1' },
        },
      ],
      crmNewsletterLinkClick: [
        {
          id: 'k1',
          url: 'https://x.com/a',
          clickedAt: d('2026-12-01T12:00:00Z'),
          issue: { id: 'i1', subject: 'Edição 1', newsletterId: 'nl1' },
        },
      ],
    })
    const entries = await newsletterSource.fetch(db, scope(), Q)
    expect(entries.map((e) => [e.category, e.action])).toEqual([
      ['CAPTURE', 'newsletter.subscribed'],
      ['COMMS_BLOCK_OPTOUT', 'newsletter.unsubscribed'],
      ['CAMPAIGN_RECEIVED', 'newsletter.received'],
      ['CONTENT_ACCESSED', 'newsletter.opened'],
      ['CLICK_REPLY', 'newsletter.clicked'],
    ])
    expect(entries[1].snippet).toBe('Muitos e-mails')
    expect(entries[4].snippet).toBe('https://x.com/a')
  })
})

describe('conversation sources', () => {
  it('WhatsApp: an AI conversation carries a snippet and a link', async () => {
    const db = fakeDb({
      whatsAppConversation: [
        {
          id: 'conv1',
          createdAt: d('2026-12-01T10:00:00Z'),
          aiActive: true,
          aiHandoff: false,
          aiCampaignId: null,
          assignedUserId: null,
          messages: [
            { text: 'Posso ajudar?', direction: 'OUT', sentByAi: true },
          ],
        },
        {
          id: 'conv2',
          createdAt: d('2026-12-02T10:00:00Z'),
          aiActive: false,
          aiHandoff: false,
          aiCampaignId: null,
          assignedUserId: 'u1',
          messages: [],
        },
      ],
      whatsAppConversationEvent: [
        {
          id: 'ev1',
          kind: 'CLOSED',
          source: 'AGENT',
          actorUserId: 'u1',
          reason: 'Resolvido',
          conversationId: 'conv2',
          createdAt: d('2026-12-02T11:00:00Z'),
        },
      ],
    })
    const entries = await whatsappConversationSource.fetch(db, scope(), Q)
    expect(entries[0]).toMatchObject({
      action: 'conversation.automated',
      origin: 'AI',
      actorLabel: 'IA',
      snippet: 'Posso ajudar?',
      link: { type: 'CONVERSATION', id: 'conv1' },
    })
    expect(entries[1]).toMatchObject({
      action: 'conversation.human',
      origin: 'USER',
    })
    expect(entries[2]).toMatchObject({
      action: 'conversation.closed',
      snippet: 'Resolvido',
    })
  })

  it('e-mail messages by direction', async () => {
    const db = fakeDb({
      crmEmailMessage: [
        {
          id: 'em1',
          direction: 'INBOUND',
          subject: 'Dúvida',
          snippet: 'Olá',
          fromEmail: 'jane@acme.com',
          createdById: 'u1',
          sentAt: d('2026-12-01T10:00:00Z'),
        },
      ],
    })
    const [entry] = await emailMessageSource.fetch(
      db,
      scope({ entityType: 'PERSON' }),
      Q,
    )
    expect(entry).toMatchObject({
      action: 'email.received',
      actorLabel: 'jane@acme.com',
      snippet: 'Olá',
    })
  })
})

describe('commercial sources', () => {
  it('opportunity: created and won', async () => {
    const db = fakeDb({
      crmOpportunity: [
        {
          id: 'o1',
          name: 'Deal',
          amount: { toString: () => '1000.00' },
          createdAt: d('2026-12-01T10:00:00Z'),
          createdById: 'u1',
          wonAt: d('2026-12-05T10:00:00Z'),
          ownerId: 'u2',
          source: null,
        },
      ],
    })
    const entries = await opportunitySource.fetch(
      db,
      scope({ entityType: 'OPPORTUNITY' }),
      Q,
    )
    expect(entries.map((e) => e.category)).toEqual([
      'COMMERCIAL_MOVE',
      'SALE_WON_LOST',
    ])
  })

  it('proposal: lifecycle, expiry as cancellation, signature', async () => {
    const db = fakeDb({
      crmProposal: [
        {
          id: 'pr1',
          name: 'Proposta A',
          createdAt: d('2026-12-01T10:00:00Z'),
          createdById: 'u1',
          sentAt: d('2026-12-02T10:00:00Z'),
          responsibleId: 'u1',
          acceptedAt: null,
          acceptedByName: null,
          expiredAt: d('2026-12-20T10:00:00Z'),
          updatedAt: d('2026-12-20T10:00:00Z'),
          status: 'EXPIRED',
          signatures: [
            {
              id: 'sg1',
              signerName: 'Jane',
              signedAt: d('2026-12-03T10:00:00Z'),
            },
          ],
        },
      ],
    })
    const entries = await proposalSource.fetch(db, scope(), Q)
    expect(entries.map((e) => e.action).sort()).toEqual([
      'proposal.created',
      'proposal.expired',
      'proposal.sent',
      'proposal.signed',
    ])
    expect(entries.find((e) => e.action === 'proposal.expired')?.category).toBe(
      'CANCELLATION',
    )
  })

  it('document events map to categories', async () => {
    const db = fakeDb({
      documentEvent: [
        {
          id: 'de1',
          type: 'OPENED',
          actorId: null,
          createdAt: d('2026-12-01T10:00:00Z'),
          document: { id: 'doc1', title: 'Contrato', kind: 'PROPOSAL' },
        },
        {
          id: 'de2',
          type: 'ACCEPTED',
          actorId: null,
          createdAt: d('2026-12-02T10:00:00Z'),
          document: { id: 'doc1', title: 'Contrato', kind: 'PROPOSAL' },
        },
        {
          id: 'de3',
          type: 'LINK_CLICKED',
          actorId: null,
          createdAt: d('2026-12-03T10:00:00Z'),
          document: { id: 'doc1', title: 'Contrato', kind: 'PROPOSAL' },
        },
      ],
    })
    const entries = await documentEventSource.fetch(db, scope(), Q)
    expect(entries.map((e) => e.category)).toEqual([
      'CONTENT_ACCESSED',
      'PROPOSAL_NEGOTIATION',
      'CLICK_REPLY',
    ])
    expect(entries[0].link).toMatchObject({ type: 'DOCUMENT', id: 'doc1' })
  })

  it('proposal views, presentations and canceled contracts', async () => {
    const db = fakeDb({
      crmProposalView: [
        {
          id: 'v1',
          durationMs: 65000,
          scrolledPct: 80,
          reachedEnd: false,
          createdAt: d('2026-12-01T10:00:00Z'),
          proposal: { id: 'pr1', name: 'Proposta A' },
        },
      ],
      crmLeadProposalPresentation: [
        {
          id: 'pp1',
          interestLevel: 'HIGH',
          format: 'ONLINE',
          amount: { toString: () => '500.00' },
          presentedAt: d('2026-12-02T10:00:00Z'),
          createdById: 'u1',
        },
      ],
      crmContract: [
        {
          id: 'ct1',
          name: 'Plano',
          status: 'CANCELED',
          ownerId: 'u1',
          updatedAt: d('2026-12-03T10:00:00Z'),
        },
      ],
    })
    expect((await proposalViewSource.fetch(db, scope(), Q))[0]).toMatchObject({
      category: 'CONTENT_ACCESSED',
      after: { durationSeconds: 65, scrolledPct: 80, reachedEnd: false },
    })
    expect(
      (await proposalPresentationSource.fetch(db, scope(), Q))[0].summary,
    ).toBe('Proposta apresentada (interesse alto)')
    expect(
      (await contractSource.fetch(db, scope({ entityType: 'COMPANY' }), Q))[0],
    ).toMatchObject({ category: 'CANCELLATION', action: 'contract.canceled' })
  })
})

describe('comms sources', () => {
  it('e-mail opt-out', async () => {
    const db = fakeDb({
      crmEmailOptOut: [
        {
          id: 'oo1',
          email: 'jane@acme.com',
          source: 'ONE_CLICK',
          campaignId: 'camp1',
          createdAt: d('2026-12-01T10:00:00Z'),
        },
      ],
    })
    const [entry] = await emailOptOutSource.fetch(db, scope(), Q)
    expect(entry).toMatchObject({
      category: 'COMMS_BLOCK_OPTOUT',
      origin: 'WEBHOOK',
      link: { type: 'CAMPAIGN', id: 'camp1' },
    })
    expect(entry.summary).toContain('descadastro em um clique')
  })

  it('WhatsApp broadcast opt-out and contact block', async () => {
    const db = fakeDb({
      whatsAppContact: [
        {
          id: 'wc1',
          broadcastOptedOutAt: d('2026-12-01T10:00:00Z'),
          broadcastOptOutSource: 'KEYWORD',
        },
      ],
      whatsAppContactBlock: [
        {
          id: 'b1',
          blockedAt: d('2026-12-02T10:00:00Z'),
          blockedById: 'u1',
          reason: 'spam',
          origin: 'STEEL',
          connectionId: 'cn1',
        },
      ],
    })
    const entries = await whatsappBlockSource.fetch(db, scope(), Q)
    expect(entries.map((e) => e.action)).toEqual([
      'whatsapp.opted_out',
      'whatsapp.blocked',
    ])
    expect(entries[0]).toMatchObject({
      origin: 'WEBHOOK',
      actorLabel: 'Titular',
    })
    expect(entries[1]).toMatchObject({ actorId: 'u1', snippet: 'spam' })
  })

  it('undone merges are reversals', async () => {
    const db = fakeDb({
      crmMergeLog: [
        {
          id: 'mg1',
          survivorId: 'p1',
          mergedId: 'p2',
          undoneAt: d('2026-12-02T10:00:00Z'),
          undoneById: 'u1',
          createdAt: d('2026-12-01T10:00:00Z'),
        },
      ],
    })
    const [entry] = await mergeUndoSource.fetch(
      db,
      scope({ entityType: 'PERSON' }),
      Q,
    )
    expect(entry).toMatchObject({
      category: 'AUTOMATION_REVERTED',
      actorId: 'u1',
      dedupeKey: 'MERGE_UNDONE:mg1',
    })
  })
})

describe('event table', () => {
  const row = (over: Partial<CrmTimelineEvent> = {}): CrmTimelineEvent => ({
    id: 'e1',
    workspaceId: 'w1',
    entityType: 'LEAD',
    entityId: 'l1',
    relatedEntities: [],
    category: 'PROFILE_CHANGE',
    action: 'field.updated',
    summary: 'Cargo: A → B',
    occurredAt: d('2026-12-01T10:00:00Z'),
    actorId: 'u1',
    actorLabel: 'Maria',
    origin: 'USER',
    source: 'ui',
    before: { jobTitle: 'A', cnpj: '12345678000190' },
    after: { jobTitle: 'B' },
    refType: 'FIELD_CHANGE',
    refId: 'ref1',
    requestId: null,
    anonymizedAt: null,
    createdAt: d('2026-12-01T10:00:00Z'),
    ...over,
  })

  it('maps a row, masks sensitive keys and exposes the idempotency key', () => {
    const entry = eventRowToEntry(row())
    expect(entry).toMatchObject({
      id: 'event:e1',
      sourceId: 'event',
      actorLabel: 'Maria',
      dedupeKey: 'FIELD_CHANGE:ref1',
      before: { jobTitle: 'A', cnpj: '••••••0190' },
    })
  })

  it('hides the content of an anonymized row', () => {
    const entry = eventRowToEntry(
      row({ anonymizedAt: d('2026-12-10T00:00:00Z') }),
    )
    expect(entry.before).toBeNull()
    expect(entry.after).toBeNull()
    expect(entry.summary).toBe('Registro anonimizado a pedido do titular')
  })

  it('queries by entity and pushes the category filter down', async () => {
    const findMany = vi.fn(async () => [row()])
    const db = { crmTimelineEvent: { findMany } } as never
    await eventTableSource.fetch(db, scope(), {
      ...Q,
      categories: ['PROFILE_CHANGE'],
    })
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          workspaceId: 'w1',
          entityType: 'LEAD',
          entityId: 'l1',
          category: { in: ['PROFILE_CHANGE'] },
        }),
      }),
    )
  })
})

describe('resolveScope', () => {
  it('gathers the person, the leads it came from and the contact keys', async () => {
    const db = {
      crmPerson: {
        findFirst: vi.fn(async () => ({
          id: 'p1',
          emails: ['Jane@Acme.com '],
          phones: ['+55 (11) 99999-0000'],
          companyId: 'c1',
          convertedFromLeads: [{ id: 'l1' }],
        })),
      },
    } as never
    expect(await resolveScope(db, 'w1', 'PERSON', 'p1')).toMatchObject({
      personIds: ['p1'],
      leadIds: ['l1'],
      companyIds: ['c1'],
      emails: ['jane@acme.com'],
      waIds: ['5511999990000'],
    })
  })

  it('is null for a record of another workspace', async () => {
    const db = { crmLead: { findFirst: vi.fn(async () => null) } } as never
    expect(await resolveScope(db, 'w1', 'LEAD', 'x')).toBeNull()
  })
})
