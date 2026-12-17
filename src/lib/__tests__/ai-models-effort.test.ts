import { describe, expect, it } from 'vitest'
import { aiModelSupportsEffort, isAiReasoningEffort } from '../ai/models'

describe('reasoning effort catalog', () => {
  it('should validate the closed effort list', () => {
    expect(isAiReasoningEffort('low')).toBe(true)
    expect(isAiReasoningEffort('high')).toBe(true)
    expect(isAiReasoningEffort('turbo')).toBe(false)
    expect(isAiReasoningEffort(null)).toBe(false)
  })

  it('should flag only the models that support effort', () => {
    expect(aiModelSupportsEffort('openai:gpt-5')).toBe(true)
    expect(aiModelSupportsEffort('openai:gpt-4o-mini')).toBe(false)
    expect(aiModelSupportsEffort('unknown:model')).toBe(false)
  })
})
