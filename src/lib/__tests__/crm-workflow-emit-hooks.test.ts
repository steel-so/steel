import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-campaign.repository')
vi.mock('@/src/repositories/whatsapp-conversation.repository')

import { emitWorkflowTrigger } from '@/src/lib/crm-workflow/emit'
import {
  clickOnce,
  emitCampaignRecipientTrigger,
  emitWhatsAppInboundTriggers,
  emitWhatsAppStatusTrigger,
} from '@/src/lib/crm-workflow/emit-hooks'
import {
  emitNewsletterBridgeTrigger,
  newsletterTriggerFor,
} from '@/src/lib/crm-workflow/emit-newsletter'
import { emitLeadScoreChanged } from '@/src/lib/crm-workflow/emit-score'
import { CrmCampaignRecipientRepository } from '@/src/repositories/crm-campaign.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'

const emit = vi.mocked(emitWorkflowTrigger)
const AT = new Date('2026-12-02T09:00:00.000Z')

const recipient = {
  id: 'rec1',
  workspaceId: 'ws1',
  campaignId: 'camp1',
  personId: 'p1',
  leadId: 'lead1',
  email: 'ana@example.com',
  waId: '5511999990000',
}

beforeEach(() => {
  emit.mockResolvedValue(undefined)
})

describe('emitCampaignRecipientTrigger()', () => {
  it('maps a recipient row to the trigger input', async () => {
    await emitCampaignRecipientTrigger({
      kind: 'message-delivered',
      recipient,
      channel: 'EMAIL',
      once: 'delivered',
      at: AT,
    })

    expect(emit).toHaveBeenCalledWith('message-delivered', {
      workspaceId: 'ws1',
      refId: 'campaign:rec1:delivered',
      entityId: 'rec1',
      leadId: 'lead1',
      personId: 'p1',
      email: 'ana@example.com',
      phone: '5511999990000',
      channel: 'EMAIL',
      source: 'campaign',
      occurredAt: AT,
      data: { campaignId: 'camp1' },
    })
  })

  it('loads the recipient when only the id is known', async () => {
    vi.mocked(CrmCampaignRecipientRepository.findById).mockResolvedValue(
      ok(recipient as never),
    )

    await emitCampaignRecipientTrigger({
      kind: 'email-opened',
      recipient: 'rec1',
      channel: 'EMAIL',
      once: 'opened',
      at: AT,
    })

    expect(emit).toHaveBeenCalledWith(
      'email-opened',
      expect.objectContaining({ refId: 'campaign:rec1:opened' }),
    )
  })

  it('emits nothing for an unknown recipient and never throws', async () => {
    vi.mocked(CrmCampaignRecipientRepository.findById).mockResolvedValue(
      ok(null),
    )
    await emitCampaignRecipientTrigger({
      kind: 'email-opened',
      recipient: 'gone',
      channel: 'EMAIL',
      once: 'opened',
      at: AT,
    })
    expect(emit).not.toHaveBeenCalled()

    vi.mocked(CrmCampaignRecipientRepository.findById).mockRejectedValue(
      new Error('db'),
    )
    await expect(
      emitCampaignRecipientTrigger({
        kind: 'email-opened',
        recipient: 'rec1',
        channel: 'EMAIL',
        once: 'opened',
        at: AT,
      }),
    ).resolves.toBeUndefined()
  })

  it('keys a click by the URL, so the same link counts once per recipient', () => {
    expect(clickOnce('https://x.com/a')).toBe(clickOnce('https://x.com/a'))
    expect(clickOnce('https://x.com/a')).not.toBe(clickOnce('https://x.com/b'))
    expect(clickOnce('https://x.com/a')).toMatch(/^clicked:[0-9a-f]{16}$/)
  })
})

describe('emitWhatsAppStatusTrigger()', () => {
  const message = {
    id: 'msg1',
    workspaceId: 'ws1',
    conversationId: 'conv1',
    direction: 'OUT' as const,
    text: 'Oi',
  }

  it('emits delivered and read for what the workspace sent', async () => {
    await emitWhatsAppStatusTrigger(message, 'DELIVERED')
    await emitWhatsAppStatusTrigger(message, 'READ')

    expect(emit).toHaveBeenNthCalledWith(
      1,
      'message-delivered',
      expect.objectContaining({
        workspaceId: 'ws1',
        refId: 'whatsapp:msg1:DELIVERED',
        channel: 'WHATSAPP',
        source: 'chat',
        data: { messageId: 'msg1', conversationId: 'conv1' },
      }),
    )
    expect(emit).toHaveBeenNthCalledWith(
      2,
      'message-read',
      expect.objectContaining({ refId: 'whatsapp:msg1:READ' }),
    )
  })

  it('ignores other statuses and inbound messages', async () => {
    await emitWhatsAppStatusTrigger(message, 'SENT')
    await emitWhatsAppStatusTrigger(message, 'FAILED')
    await emitWhatsAppStatusTrigger({ ...message, direction: 'IN' }, 'READ')
    expect(emit).not.toHaveBeenCalled()
  })

  it('looks the contact of the conversation up lazily', async () => {
    vi.mocked(WhatsAppConversationRepository.findById).mockResolvedValue(
      ok({ contact: { crmPersonId: 'p7', waId: '5511888880000' } } as never),
    )
    await emitWhatsAppStatusTrigger(message, 'READ')

    const input = emit.mock.calls[0]?.[1]
    expect(WhatsAppConversationRepository.findById).not.toHaveBeenCalled()
    await expect(input?.lookup?.()).resolves.toEqual({
      personId: 'p7',
      phone: '5511888880000',
    })
    expect(WhatsAppConversationRepository.findById).toHaveBeenCalledWith(
      'conv1',
      'ws1',
    )
  })

  it('has no contact hints when the conversation is gone', async () => {
    vi.mocked(WhatsAppConversationRepository.findById).mockResolvedValue(
      ok(null),
    )
    await emitWhatsAppStatusTrigger(message, 'READ')
    await expect(emit.mock.calls[0]?.[1].lookup?.()).resolves.toBeNull()
  })
})

describe('emitWhatsAppInboundTriggers()', () => {
  const base = {
    workspaceId: 'ws1',
    conversationId: 'conv1',
    messageId: 'in1',
    text: 'Quero saber mais',
    contact: { waId: '5511999990000', crmPersonId: 'p1' },
    at: AT,
  }

  it('emits a reply for every inbound message', async () => {
    await emitWhatsAppInboundTriggers({ ...base, type: 'TEXT' })

    expect(emit).toHaveBeenCalledTimes(1)
    expect(emit).toHaveBeenCalledWith('message-replied', {
      workspaceId: 'ws1',
      refId: 'whatsapp:in1',
      entityId: 'in1',
      personId: 'p1',
      phone: '5511999990000',
      channel: 'WHATSAPP',
      source: 'chat',
      occurredAt: AT,
      data: {
        messageId: 'in1',
        conversationId: 'conv1',
        text: 'Quero saber mais',
      },
    })
  })

  it('also emits the button click when the contact tapped a button', async () => {
    await emitWhatsAppInboundTriggers({
      ...base,
      type: 'BUTTON',
      buttonPayload: 'btn_saber_mais',
    })

    expect(emit.mock.calls.map(([kind]) => kind)).toEqual([
      'message-replied',
      'button-clicked',
    ])
    expect(emit.mock.calls[1]?.[1]).toMatchObject({
      data: {
        buttonText: 'Quero saber mais',
        buttonPayload: 'btn_saber_mais',
      },
    })
  })

  it('does not treat a button message without payload as a click', async () => {
    await emitWhatsAppInboundTriggers({ ...base, type: 'BUTTON' })
    expect(emit).toHaveBeenCalledTimes(1)
  })
})

describe('newsletterTriggerFor()', () => {
  const subscriber = {
    id: 'sub1',
    workspaceId: 'ws1',
    newsletterId: 'nl1',
    email: 'ana@example.com',
  }

  it.each([
    [
      { type: 'issue_received', subscriberId: 'sub1', issueId: 'i1' },
      'message-delivered',
      'EMAIL',
    ],
    [
      { type: 'welcome_received', subscriberId: 'sub1', stepId: 's1' },
      'message-delivered',
      'EMAIL',
    ],
    [
      { type: 'issue_opened', subscriberId: 'sub1', issueId: 'i1' },
      'email-opened',
      'EMAIL',
    ],
    [
      { type: 'welcome_opened', subscriberId: 'sub1', stepId: 's1' },
      'email-opened',
      'EMAIL',
    ],
    [
      {
        type: 'link_clicked',
        subscriberId: 'sub1',
        issueId: 'i1',
        recipientId: 'r1',
        url: 'https://x.com',
      },
      'link-clicked',
      'EMAIL',
    ],
    [
      {
        type: 'welcome_link_clicked',
        subscriberId: 'sub1',
        stepId: 's1',
        deliveryId: 'd1',
        url: 'https://x.com',
      },
      'link-clicked',
      'EMAIL',
    ],
    [
      { type: 'issue_whatsapp_read', subscriberId: 'sub1', issueId: 'i1' },
      'message-read',
      'WHATSAPP',
    ],
  ] as const)('maps %j to %s on %s', (event, kind, channel) => {
    const trigger = newsletterTriggerFor(event, subscriber, 'p1', AT)
    expect(trigger?.kind).toBe(kind)
    expect(trigger?.input).toMatchObject({
      workspaceId: 'ws1',
      personId: 'p1',
      email: 'ana@example.com',
      channel,
      source: 'newsletter',
      entityId: 'sub1',
      occurredAt: AT,
    })
    expect(trigger?.input.refId.startsWith('newsletter:sub1:')).toBe(true)
  })

  it('has no automation trigger for subscribe and unsubscribe', () => {
    for (const type of ['subscribed', 'confirmed', 'unsubscribed'] as const) {
      expect(
        newsletterTriggerFor({ type, subscriberId: 'sub1' }, subscriber, null),
      ).toBeNull()
    }
  })

  it('keys two clicks on different links apart and the same link together', () => {
    const click = (url: string) =>
      newsletterTriggerFor(
        {
          type: 'link_clicked',
          subscriberId: 'sub1',
          issueId: 'i1',
          recipientId: 'r1',
          url,
        },
        subscriber,
        null,
      )?.input.refId
    expect(click('https://x.com/a')).toBe(click('https://x.com/a'))
    expect(click('https://x.com/a')).not.toBe(click('https://x.com/b'))
  })

  it('emits through the trigger entry point', async () => {
    await emitNewsletterBridgeTrigger(
      { type: 'issue_opened', subscriberId: 'sub1', issueId: 'i1' },
      subscriber,
      'p1',
    )
    expect(emit).toHaveBeenCalledWith(
      'email-opened',
      expect.objectContaining({ refId: 'newsletter:sub1:issue:i1:opened' }),
    )

    emit.mockClear()
    await emitNewsletterBridgeTrigger(
      { type: 'unsubscribed', subscriberId: 'sub1' },
      subscriber,
      'p1',
    )
    expect(emit).not.toHaveBeenCalled()
  })
})

describe('emitLeadScoreChanged()', () => {
  const move = {
    workspaceId: 'ws1',
    leadId: 'lead1',
    previousScore: 40,
    newScore: 55,
    reason: 'lead_replied',
    eventKey: 'lead_replied:whatsapp:m1',
  }

  it('emits the previous and new score with the delta', async () => {
    await emitLeadScoreChanged(move)

    expect(emit).toHaveBeenCalledWith('lead-score-changed', {
      workspaceId: 'ws1',
      refId: 'lead1:lead_replied:whatsapp:m1',
      entityId: 'lead1',
      leadId: 'lead1',
      source: 'system',
      data: {
        previousScore: 40,
        newScore: 55,
        delta: 15,
        reason: 'lead_replied',
      },
    })
  })

  it('does not emit when the score did not move', async () => {
    await emitLeadScoreChanged({ ...move, newScore: 40 })
    expect(emit).not.toHaveBeenCalled()
  })

  it('never rejects', async () => {
    emit.mockRejectedValue(new Error('boom'))
    await expect(emitLeadScoreChanged(move)).resolves.toBeUndefined()
  })
})
