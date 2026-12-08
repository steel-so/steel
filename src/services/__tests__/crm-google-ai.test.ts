import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))
vi.mock('../ai-usage.service', () => ({
  AiUsageService: { prepare: vi.fn(), record: vi.fn() },
}))
vi.mock('../feature-flag.service', () => ({ assertFeature: vi.fn() }))

import { logger } from '@/lib/axiom/logger'
import { AiUsageService } from '../ai-usage.service'
import { runGoogleSuggestion } from '../crm-google-ai'
import { assertFeature } from '../feature-flag.service'

const chat = vi.fn()
const input = {
  actorId: 'u',
  workspaceId: 'w',
  surface: 'description' as const,
  system: 'sys',
  user: 'usr',
}

describe('runGoogleSuggestion', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(assertFeature).mockResolvedValue(ok(undefined) as never)
    vi.mocked(AiUsageService.prepare).mockResolvedValue(
      ok({
        provider: { chat },
        model: { model: 'm1', provider: 'anthropic', key: 'k1' },
      }) as never,
    )
    chat.mockResolvedValue({
      text: '{"suggestion":"Texto"}',
      usage: { in: 1, out: 2 },
    })
  })

  it('stops when the plan lacks the feature', async () => {
    vi.mocked(assertFeature).mockResolvedValue(err(forbidden('plano')) as never)
    expectErr(await runGoogleSuggestion(input), 'FORBIDDEN')
    expect(AiUsageService.prepare).not.toHaveBeenCalled()
  })

  it('stops when the quota gate fails', async () => {
    vi.mocked(AiUsageService.prepare).mockResolvedValue(
      err(forbidden('quota')) as never,
    )
    expectErr(await runGoogleSuggestion(input), 'FORBIDDEN')
  })

  it('returns the suggestion and records usage', async () => {
    expect(expectOk(await runGoogleSuggestion(input))).toBe('Texto')
    expect(chat).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'm1',
        system: 'sys',
        messages: [{ role: 'user', content: 'usr' }],
        maxTokens: 900,
      }),
    )
    expect(AiUsageService.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        workspaceId: 'w',
        userId: 'u',
        scope: { module: 'CRM' },
      }),
    )
  })

  it('maps provider failures to an AI error', async () => {
    chat.mockRejectedValueOnce(new Error('overloaded'))
    expectErr(await runGoogleSuggestion(input), 'CRM_GOOGLE_AI_FAILED')
    expect(logger.error).toHaveBeenCalledWith(
      'crm_google_ai.provider_failed',
      expect.objectContaining({ message: 'overloaded' }),
    )
    chat.mockRejectedValueOnce('str')
    expectErr(await runGoogleSuggestion(input), 'CRM_GOOGLE_AI_FAILED')
  })

  it.each(['not json', '{"suggestion":"   "}', '{"other":1}'])(
    'rejects invalid output %s',
    async (text) => {
      chat.mockResolvedValue({ text, usage: {} })
      expectErr(await runGoogleSuggestion(input), 'CRM_GOOGLE_AI_FAILED')
      expect(logger.warn).toHaveBeenCalledWith(
        'crm_google_ai.invalid_output',
        expect.objectContaining({ model: 'k1' }),
      )
    },
  )
})
