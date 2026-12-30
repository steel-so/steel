import { describe, expect, it } from 'vitest'
import {
  createFakeFusedChunk,
  createFakeKnowledgeDocument,
} from '@/src/__tests__/factories/ai-knowledge.factory'
import { selectPassages } from '@/src/lib/ai/knowledge/passages'
import { toKnowledgeChunks } from '@/src/mappers/ai-knowledge.mapper'

const LIMITS = { sources: 8, chunksPerSource: 3, chars: 11_000 }

const hit = (sourceId: string, chunkIndex: number, content: string) =>
  createFakeFusedChunk({ sourceId, chunkIndex, content })

describe('selectPassages', () => {
  it('should give back the text of the source without repeating the overlap', () => {
    const text = Array.from(
      { length: 60 },
      (_, i) => `Regra ${i}: o prazo do item ${i} é de ${i * 3} dias úteis.`,
    ).join('\n')
    const chunks = toKnowledgeChunks(createFakeKnowledgeDocument({ text }))
    expect(chunks.length).toBeGreaterThan(1)

    const [passage] = selectPassages(
      chunks
        .slice(0, 3)
        .reverse()
        .map((c) => hit('page1', c.chunkIndex, c.content)),
      LIMITS,
    )

    expect(text.startsWith(passage.text)).toBe(true)
  })

  it('should mark what was left out between two chunks', () => {
    const [passage] = selectPassages(
      [hit('a', 4, 'Multa de 20%.'), hit('a', 1, 'Vigência de 12 meses.')],
      LIMITS,
    )
    expect(passage.text).toBe('Vigência de 12 meses.\n[…]\nMulta de 20%.')
    expect(passage.best.chunkIndex).toBe(4)
  })

  it('should keep the ranking and respect every limit', () => {
    const passages = selectPassages(
      [
        hit('a', 0, 'a'.repeat(40)),
        hit('a', 2, 'b'.repeat(40)),
        hit('b', 0, 'c'.repeat(40)),
        hit('a', 4, 'd'),
        hit('c', 0, 'e'),
        hit('d', 0, 'f'),
      ],
      { sources: 3, chunksPerSource: 2, chars: 100 },
    )
    expect(passages.map((p) => p.best.sourceId)).toEqual(['a', 'b', 'c'])
    expect(passages[0].text).toContain('b')
    expect(passages[0].text).not.toContain('d')
    // Over the budget: the source is still listed, without text.
    expect(passages[1].text).toBe('')
    expect(passages[2].text).toBe('e')
  })
})
