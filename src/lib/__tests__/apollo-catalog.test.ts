import { describe, expect, it } from 'vitest'
import {
  editDistance,
  matchScore,
  normalizeCatalogTerm,
  suggestKeywords,
  uniqueCatalogTerms,
} from '@/src/lib/integrations/apollo-catalog'

describe('apollo catalog terms', () => {
  it('strips accents, case and extra spaces', () => {
    expect(normalizeCatalogTerm('  Saúde   Pública ')).toBe('saude publica')
  })

  it('dedupes by normalized term keeping the first spelling', () => {
    const terms = uniqueCatalogTerms(['Clínica', 'clinica', ' ', 'Hospital'])
    expect(terms).toEqual([
      { term: 'Clínica', normalizedTerm: 'clinica' },
      { term: 'Hospital', normalizedTerm: 'hospital' },
    ])
  })
})

describe('suggestKeywords', () => {
  it('skips generic terms and caps the count', () => {
    const suggested = suggestKeywords(
      ['Healthcare', 'hospital', 'b2c', 'telemedicine', 'oncology'],
      2,
    )
    expect(suggested).toEqual(['hospital', 'telemedicine'])
  })
})

describe('matching', () => {
  it('scores exact above prefix above typo, and 0 for unrelated text', () => {
    expect(matchScore('saude', 'saude')).toBe(3)
    expect(matchScore('hosp', 'hospital')).toBe(2)
    expect(matchScore('saudee', 'saude')).toBe(1)
    expect(matchScore('xyz', 'saude')).toBe(0)
  })

  it('computes the edit distance', () => {
    expect(editDistance('saude', 'saudee')).toBe(1)
    expect(editDistance('abc', 'xyz')).toBe(3)
  })
})
