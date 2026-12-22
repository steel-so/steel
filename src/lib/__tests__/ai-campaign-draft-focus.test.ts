import { describe, expect, it, vi } from 'vitest'
import { campaignStartedAt } from '@/src/lib/ai/campaign/draft-focus'
import { err, ok } from '@/src/lib/result'
import { AiMessageRepository } from '@/src/repositories/ai-conversation.repository'

vi.mock('@/src/repositories/ai-conversation.repository', () => ({
  AiMessageRepository: { firstToolCallAt: vi.fn() },
}))

const scope = { conversationId: 'conv-1', workspaceId: 'ws-1', userId: 'u-1' }
const first = vi.mocked(AiMessageRepository.firstToolCallAt)

describe('campaignStartedAt()', () => {
  it('should ask for the first card or save-draft call of this conversation', async () => {
    const at = new Date('2026-12-22T15:05:00Z')
    first.mockResolvedValue(ok(at))

    expect(await campaignStartedAt(scope)).toEqual(at)
    expect(first).toHaveBeenCalledWith(scope, [
      'crm_campaign_open_wizard',
      'crm_campaign_save_draft',
    ])
  })

  it('should be undefined when the chat never opened the card', async () => {
    first.mockResolvedValue(ok(null))

    expect(await campaignStartedAt(scope)).toBeUndefined()
  })

  it('should be undefined when the read fails', async () => {
    first.mockResolvedValue(err({ code: 'DB', message: 'x' } as never))

    expect(await campaignStartedAt(scope)).toBeUndefined()
  })
})
