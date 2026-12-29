import { expect, it, vi } from 'vitest'

vi.mock('@/lib/env/server', () => ({
  OPENAI_API_KEY: 'sk-test',
  ANTHROPIC_API_KEY: 'sk-ant-test',
  AI_SDK_PROVIDERS: 'anthropic, openai',
}))
vi.mock('../ai/sdk-provider', () => ({
  createSdkOpenAiProvider: vi.fn(() => 'sdk openai'),
  createSdkAnthropicProvider: vi.fn(() => 'sdk anthropic'),
}))

import { getAiProvider } from '../ai'

it('should build the AI SDK adapter of every provider in AI_SDK_PROVIDERS', () => {
  expect(getAiProvider('openai')).toBe('sdk openai')
  expect(getAiProvider('anthropic')).toBe('sdk anthropic')
})
