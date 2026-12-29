import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/env/server', () => ({
  OPENAI_API_KEY: 'sk-test',
  ANTHROPIC_API_KEY: undefined,
  AI_SDK_PROVIDERS: undefined,
}))

import { getAiProvider, getOpenAiClient, isAiProviderConfigured } from '../ai'

describe('AI provider factory', () => {
  it('should report a provider as configured only when its key exists', () => {
    expect(isAiProviderConfigured('openai')).toBe(true)
    expect(isAiProviderConfigured('anthropic')).toBe(false)
  })

  it('should return null for a provider without an API key', () => {
    expect(getAiProvider('anthropic')).toBeNull()
  })

  it('should build (and reuse) the adapter for a configured provider', () => {
    const provider = getAiProvider('openai')
    expect(provider?.id).toBe('openai')
    expect(getAiProvider('openai')).toBe(provider)
  })

  it('should expose a raw OpenAI client (transcription) when its key exists', () => {
    const client = getOpenAiClient()
    expect(client).not.toBeNull()
    expect(client?.apiKey).toBe('sk-test')
  })
})
