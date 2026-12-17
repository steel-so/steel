import { describe, expect, it } from 'vitest'
import {
  countAgainst,
  estimateNewTotal,
  isGenericEmailDomain,
  normalizeDedupeEmail,
  normalizeDedupeKeys,
  normalizeDedupePhone,
} from '@/src/lib/integrations/apollo-dedupe'

describe('apollo-dedupe', () => {
  it('normalizes e-mails to lowercase and rejects malformed ones', () => {
    expect(normalizeDedupeEmail(' Ana@Clinica.COM ')).toBe('ana@clinica.com')
    expect(normalizeDedupeEmail('sem-arroba')).toBeNull()
    expect(normalizeDedupeEmail('a b@c.com')).toBeNull()
  })

  it('keeps only digits of phones within the E.164 length', () => {
    expect(normalizeDedupePhone('+55 (41) 99999-0000')).toBe('5541999990000')
    expect(normalizeDedupePhone('1234567')).toBeNull()
    expect(normalizeDedupePhone('1'.repeat(16))).toBeNull()
  })

  it('normalizes, deduplicates and counts invalid keys', () => {
    const { keys, invalid } = normalizeDedupeKeys({
      emails: ['A@b.com', 'a@b.com', 'x'],
      phones: ['(41) 99999-0000', '41999990000'],
      domains: ['https://www.Clinica.com/x', 'nao é domínio'],
    })

    expect(keys).toEqual({
      emails: ['a@b.com'],
      phones: ['41999990000'],
      domains: ['clinica.com'],
    })
    expect(invalid).toBe(2)
  })

  it('drops generic mail providers from the domain keys and reports them', () => {
    const { keys, invalid, ignoredGenericDomains } = normalizeDedupeKeys({
      emails: [],
      phones: [],
      domains: [
        'gmail.com',
        'Hotmail.com',
        'outlook.com',
        'yahoo.com',
        'icloud.com',
        'live.com',
        'uol.com.br',
        'bol.com.br',
        'terra.com.br',
        'clinica.com.br',
      ],
    })

    expect(keys.domains).toEqual(['clinica.com.br'])
    expect(ignoredGenericDomains).toHaveLength(9)
    expect(invalid).toBe(0)
    expect(isGenericEmailDomain('clinica.com.br')).toBe(false)
  })

  it('counts existing and new keys', () => {
    expect(countAgainst(['a', 'b', 'c'], new Set(['b', 'z']))).toEqual({
      total: 3,
      existing: 1,
      new: 2,
    })
    expect(countAgainst([], new Set(['b']))).toEqual({
      total: 0,
      existing: 0,
      new: 0,
    })
  })

  it('scales the new share of a sample to the total', () => {
    expect(estimateNewTotal(1000, 50, 40)).toBe(800)
    expect(estimateNewTotal(1000, 0, 0)).toBeNull()
  })
})
