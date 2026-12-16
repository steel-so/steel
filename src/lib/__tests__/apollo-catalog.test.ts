import { describe, expect, it } from 'vitest'
import {
  normalizeCatalogTerm,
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
