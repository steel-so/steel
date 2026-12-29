import { describe, expect, it } from 'vitest'
import {
  aiModelEffortLevels,
  aiModelSupportsEffort,
  aiReasoningPlan,
  isAiReasoningEffort,
} from '../ai/models'

describe('reasoning effort catalog', () => {
  it('should validate the closed effort list', () => {
    expect(isAiReasoningEffort('low')).toBe(true)
    expect(isAiReasoningEffort('high')).toBe(true)
    expect(isAiReasoningEffort('turbo')).toBe(false)
    expect(isAiReasoningEffort(null)).toBe(false)
  })

  it('should flag only the models that support effort', () => {
    expect(aiModelSupportsEffort('openai:gpt-6.2-sol')).toBe(true)
    expect(aiModelSupportsEffort('anthropic:claude-haiku-4-5')).toBe(false)
    expect(aiModelSupportsEffort('unknown:model')).toBe(false)
  })

  it('should list the efforts a model accepts, none when unsupported', () => {
    expect(aiModelEffortLevels('openai:gpt-6.2-sol')).toEqual([
      'low',
      'medium',
      'high',
    ])
    expect(aiModelEffortLevels('anthropic:claude-haiku-4-5')).toEqual([])
    expect(aiModelEffortLevels('unknown:model')).toEqual([])
  })
})

describe('aiReasoningPlan()', () => {
  it('should answer a short call without reasoning', () => {
    for (const key of ['openai:gpt-6-luna', 'anthropic:claude-sonnet-5']) {
      expect(aiReasoningPlan(key, { maxTokens: 60 })).toEqual({
        effort: 'off',
        maxTokens: 60,
      })
    }
  })

  it('should leave room to reason when the model cannot turn it off', () => {
    expect(aiReasoningPlan('openai:gpt-6.2-sol', { maxTokens: 60 })).toEqual({
      effort: 'low',
      maxTokens: 2_060,
    })
  })

  it('should keep the provider default on long and uncapped calls', () => {
    expect(aiReasoningPlan('openai:gpt-6-luna', { maxTokens: 6_000 })).toEqual({
      maxTokens: 6_000,
    })
    expect(aiReasoningPlan('openai:gpt-6-luna', {})).toEqual({})
  })

  it('should keep the effort the caller asked for', () => {
    expect(
      aiReasoningPlan('openai:gpt-6-luna', {
        maxTokens: 60,
        reasoningEffort: 'high',
      }),
    ).toEqual({ effort: 'high', maxTokens: 60 })
  })

  it('should not touch a model without reasoning', () => {
    expect(
      aiReasoningPlan('anthropic:claude-haiku-4-5', {
        maxTokens: 60,
        reasoningEffort: 'high',
      }),
    ).toEqual({ maxTokens: 60 })
  })
})
