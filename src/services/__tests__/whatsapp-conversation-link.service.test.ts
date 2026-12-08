import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ok } from '@/src/lib/result'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'
import { WhatsAppConversationInsightsRepository } from '@/src/repositories/whatsapp-conversation-insights.repository'
import { WhatsAppConversationLinkService } from '@/src/services/whatsapp-conversation-link.service'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/repositories/crm-lead.repository', () => ({
  CrmLeadRepository: { findOpenByContacts: vi.fn() },
}))
vi.mock('@/src/repositories/whatsapp-conversation.repository', () => ({
  WhatsAppConversationRepository: { findByIdRaw: vi.fn(), update: vi.fn() },
}))
vi.mock('@/src/repositories/whatsapp-conversation-insights.repository', () => ({
  WhatsAppConversationInsightsRepository: {
    findContactIdentity: vi.fn(),
    findLatestCampaignId: vi.fn(),
  },
}))

const findRaw = vi.mocked(WhatsAppConversationRepository.findByIdRaw)
const update = vi.mocked(WhatsAppConversationRepository.update)
const findLead = vi.mocked(CrmLeadRepository.findOpenByContacts)
const identity = vi.mocked(
  WhatsAppConversationInsightsRepository.findContactIdentity,
)
const campaign = vi.mocked(
  WhatsAppConversationInsightsRepository.findLatestCampaignId,
)

const conversation = {
  id: 'cv1',
  workspaceId: 'ws1',
  contactId: 'ct1',
  leadId: null,
  crmCampaignId: null,
  createdAt: new Date('2026-12-01'),
}

describe('WhatsAppConversationLinkService.link', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    findRaw.mockResolvedValue(ok(conversation as never))
    identity.mockResolvedValue(
      ok({ waId: '5581999990000', personEmails: ['Ana@X.com'] }),
    )
    findLead.mockResolvedValue(ok({ id: 'l1' } as never))
    campaign.mockResolvedValue(ok('cp1'))
    update.mockResolvedValue(ok({} as never))
  })

  it('links the lead (phone + person e-mails) and the campaign', async () => {
    const result = await WhatsAppConversationLinkService.link('cv1')

    expect(findLead).toHaveBeenCalledWith('ws1', {
      emails: ['ana@x.com'],
      phones: ['5581999990000'],
    })
    expect(campaign).toHaveBeenCalledWith(
      'ws1',
      '5581999990000',
      conversation.createdAt,
    )
    expect(update).toHaveBeenCalledWith('cv1', {
      leadId: 'l1',
      crmCampaignId: 'cp1',
    })
    expect(result).toEqual(ok({ leadId: 'l1', crmCampaignId: 'cp1' }))
  })

  it('does not touch a conversation that is already fully linked', async () => {
    findRaw.mockResolvedValue(
      ok({ ...conversation, leadId: 'l0', crmCampaignId: 'cp0' } as never),
    )

    const result = await WhatsAppConversationLinkService.link('cv1')

    expect(identity).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
    expect(result).toEqual(ok({ leadId: 'l0', crmCampaignId: 'cp0' }))
  })

  it('keeps an existing lead and only fills the campaign', async () => {
    findRaw.mockResolvedValue(ok({ ...conversation, leadId: 'l0' } as never))

    await WhatsAppConversationLinkService.link('cv1')

    expect(findLead).not.toHaveBeenCalled()
    expect(update).toHaveBeenCalledWith('cv1', {
      leadId: 'l0',
      crmCampaignId: 'cp1',
    })
  })

  it('writes nothing when nothing matches', async () => {
    findLead.mockResolvedValue(ok(null))
    campaign.mockResolvedValue(ok(null))

    const result = await WhatsAppConversationLinkService.link('cv1')

    expect(update).not.toHaveBeenCalled()
    expect(result).toEqual(ok({ leadId: null, crmCampaignId: null }))
  })
})
