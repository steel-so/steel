import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ok } from '@/src/lib/result'
import { WhatsAppAiConfigRepository } from '@/src/repositories/whatsapp-ai-config.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'
import { WhatsAppConversationInsightsRepository } from '@/src/repositories/whatsapp-conversation-insights.repository'
import { WhatsAppMessageRepository } from '@/src/repositories/whatsapp-message.repository'
import { AiUsageService } from '@/src/services/ai-usage.service'
import { WhatsAppConversationLinkService } from '@/src/services/whatsapp-conversation-link.service'
import { WhatsAppInsightsService } from '@/src/services/whatsapp-insights.service'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/repositories/whatsapp-ai-config.repository', () => ({
  WhatsAppAiConfigRepository: { findByWorkspace: vi.fn() },
}))
vi.mock('@/src/repositories/whatsapp-conversation.repository', () => ({
  WhatsAppConversationRepository: { findByIdRaw: vi.fn() },
}))
vi.mock('@/src/repositories/whatsapp-message.repository', () => ({
  WhatsAppMessageRepository: { listLatestByConversation: vi.fn() },
}))
vi.mock('@/src/repositories/whatsapp-conversation-insights.repository', () => ({
  WhatsAppConversationInsightsRepository: {
    listActiveProducts: vi.fn(),
    saveInsights: vi.fn(),
    addLeadInterestProduct: vi.fn(),
  },
}))
vi.mock('@/src/services/ai-usage.service', () => ({
  AiUsageService: { prepare: vi.fn(), record: vi.fn() },
}))
vi.mock('@/src/services/whatsapp-conversation-link.service', () => ({
  WhatsAppConversationLinkService: { link: vi.fn() },
}))

const chat = vi.fn()
const repo = vi.mocked(WhatsAppConversationInsightsRepository)

describe('WhatsAppInsightsService.analyze', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(WhatsAppConversationRepository.findByIdRaw).mockResolvedValue(
      ok({ id: 'cv1', workspaceId: 'ws1' } as never),
    )
    vi.mocked(WhatsAppAiConfigRepository.findByWorkspace).mockResolvedValue(
      ok({} as never),
    )
    vi.mocked(
      WhatsAppMessageRepository.listLatestByConversation,
    ).mockResolvedValue(
      ok([
        { direction: 'IN', text: 'Quanto custa a Fibra 500?' },
        { direction: 'OUT', text: 'Olá!' },
      ] as never),
    )
    repo.listActiveProducts.mockResolvedValue(
      ok([{ id: 'p1', name: 'Fibra 500' }]),
    )
    repo.saveInsights.mockResolvedValue(ok(undefined))
    repo.addLeadInterestProduct.mockResolvedValue(ok(undefined))
    vi.mocked(AiUsageService.prepare).mockResolvedValue(
      ok({
        provider: { chat },
        model: { model: 'm', provider: 'openai' },
      } as never),
    )
    chat.mockResolvedValue({
      usage: {},
      text: JSON.stringify({
        needs: ['internet para home office'],
        questions: ['Qual o preço?'],
        objections: [],
        buyIntent: 'HIGH',
        interestProduct: 'fibra 500',
      }),
    })
    vi.mocked(WhatsAppConversationLinkService.link).mockResolvedValue(
      ok({ leadId: 'l1', crmCampaignId: null }),
    )
  })

  it('saves the reading, resolves the catalog product and tags the lead', async () => {
    const result = await WhatsAppInsightsService.analyze('cv1')

    expect(result.ok && result.value).toMatchObject({
      buyIntent: 'HIGH',
      interestProduct: 'Fibra 500',
      interestProductId: 'p1',
    })
    expect(repo.saveInsights).toHaveBeenCalledWith(
      'cv1',
      expect.objectContaining({ interestProductId: 'p1' }),
    )
    expect(repo.addLeadInterestProduct).toHaveBeenCalledWith('l1', 'p1')
  })

  it('returns null without calling the model when the client wrote nothing', async () => {
    vi.mocked(
      WhatsAppMessageRepository.listLatestByConversation,
    ).mockResolvedValue(ok([{ direction: 'OUT', text: 'Olá!' }] as never))

    const result = await WhatsAppInsightsService.analyze('cv1')

    expect(result).toEqual(ok(null))
    expect(chat).not.toHaveBeenCalled()
  })

  it('returns null when the provider fails', async () => {
    chat.mockRejectedValue(new Error('boom'))
    expect(await WhatsAppInsightsService.analyze('cv1')).toEqual(ok(null))
    expect(repo.saveInsights).not.toHaveBeenCalled()
  })
})
