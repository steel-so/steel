import { describe, expect, it } from 'vitest'
import {
  containsEvidence,
  summarizeRetrieval,
} from '@/src/lib/ai/knowledge/retrieval-metrics'

describe('retrieval metrics', () => {
  it('should find a sentence in a tool result whatever its spacing', () => {
    const result = JSON.stringify({
      text: 'Item “Plus”:\nA multa é de\n20%, dita "rescisória".',
    })
    expect(
      containsEvidence(result, 'a multa é de 20%, dita "rescisória"'),
    ).toBe(true)
    expect(containsEvidence(result, 'a multa é de 30%')).toBe(false)
  })

  it('should summarize ranks and what was delivered', () => {
    expect(
      summarizeRetrieval([
        { rank: 1, delivered: true },
        { rank: 2, delivered: false },
        { rank: 4, delivered: true },
        { rank: null, delivered: false },
      ]),
    ).toEqual({
      questions: 4,
      hitAt1: 0.25,
      hitAt3: 0.5,
      hitAt8: 0.75,
      mrr: 0.4375,
      delivered: 0.5,
    })
    expect(summarizeRetrieval([]).mrr).toBe(0)
  })
})
