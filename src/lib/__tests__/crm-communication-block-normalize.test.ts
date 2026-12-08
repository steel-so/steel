import { describe, expect, it } from 'vitest'
import {
  emailDomain,
  inferBlockKind,
  normalizeBlockValue,
  normalizeDomain,
  normalizeEmail,
  normalizePhone,
  phoneVariants,
  scopeCoversChannel,
} from '@/src/lib/crm-communication-block/normalize'

describe('normalizeEmail', () => {
  it('lower-cases and trims', () => {
    expect(normalizeEmail('  Fulano@Empresa.COM ')).toBe('fulano@empresa.com')
  })

  it('rejects values that are not an address', () => {
    expect(normalizeEmail('sem-arroba')).toBeNull()
    expect(normalizeEmail('a@b')).toBeNull()
    expect(normalizeEmail('')).toBeNull()
    expect(normalizeEmail(null)).toBeNull()
  })

  it('reads the domain of an address', () => {
    expect(emailDomain('fulano@empresa.com')).toBe('empresa.com')
  })
})

describe('normalizeDomain', () => {
  it.each([
    ['empresa.com', 'empresa.com'],
    ['@Empresa.com', 'empresa.com'],
    ['www.empresa.com', 'empresa.com'],
    ['https://www.Empresa.com/pagina?x=1', 'empresa.com'],
    ['fulano@empresa.com.br', 'empresa.com.br'],
  ])('%s -> %s', (raw, expected) => {
    expect(normalizeDomain(raw)).toBe(expected)
  })

  it('rejects text that is not a domain', () => {
    expect(normalizeDomain('empresa')).toBeNull()
    expect(normalizeDomain('')).toBeNull()
    expect(normalizeDomain(undefined)).toBeNull()
  })
})

describe('normalizePhone', () => {
  it('keeps digits with the country code', () => {
    expect(normalizePhone('+55 (11) 99999-0000')).toBe('5511999990000')
  })

  it('adds 55 to a national number', () => {
    expect(normalizePhone('11999990000')).toBe('5511999990000')
    expect(normalizePhone('1133334444')).toBe('551133334444')
  })

  it('drops a 00 prefix', () => {
    expect(normalizePhone('005511999990000')).toBe('5511999990000')
  })

  it('rejects numbers with the wrong size', () => {
    expect(normalizePhone('12345')).toBeNull()
    expect(normalizePhone('1234567890123456')).toBeNull()
    expect(normalizePhone(null)).toBeNull()
  })
})

describe('phoneVariants', () => {
  it('covers with and without 55', () => {
    const variants = phoneVariants('5511999990000')
    expect(variants[0]).toBe('5511999990000')
    expect(variants).toContain('11999990000')
  })

  it('covers the mobile ninth digit both ways', () => {
    const modern = phoneVariants('+55 11 99999-0000')
    expect(modern).toEqual(
      expect.arrayContaining([
        '5511999990000',
        '11999990000',
        '551199990000',
        '1199990000',
      ]),
    )
    const old = phoneVariants('551199990000')
    expect(old).toEqual(
      expect.arrayContaining(['551199990000', '5511999990000', '11999990000']),
    )
  })

  it('does not invent a ninth digit for a landline', () => {
    const landline = phoneVariants('551133334444')
    expect(landline).toContain('1133334444')
    expect(landline).not.toContain('5511933334444')
  })

  it('is empty for an invalid number', () => {
    expect(phoneVariants('123')).toEqual([])
  })

  it('matches the same person typed in different ways', () => {
    const a = new Set(phoneVariants('(11) 99999-0000'))
    expect(phoneVariants('+5511999990000').some((v) => a.has(v))).toBe(true)
  })
})

describe('normalizeBlockValue', () => {
  it('dispatches by kind', () => {
    expect(normalizeBlockValue('EMAIL', 'A@B.com')).toBe('a@b.com')
    expect(normalizeBlockValue('PHONE', '11999990000')).toBe('5511999990000')
    expect(normalizeBlockValue('DOMAIN', 'WWW.B.com')).toBe('b.com')
    expect(normalizeBlockValue('EMAIL', 'nope')).toBeNull()
  })
})

describe('inferBlockKind', () => {
  it.each([
    ['fulano@empresa.com', 'EMAIL'],
    ['@empresa.com', 'DOMAIN'],
    ['empresa.com.br', 'DOMAIN'],
    ['+55 11 99999-0000', 'PHONE'],
    ['11999990000', 'PHONE'],
  ])('%s is %s', (raw, kind) => {
    expect(inferBlockKind(raw)).toBe(kind)
  })

  it('returns null for garbage', () => {
    expect(inferBlockKind('???')).toBeNull()
    expect(inferBlockKind('  ')).toBeNull()
  })
})

describe('scopeCoversChannel', () => {
  it('ALL covers every channel, a scoped block only its own', () => {
    expect(scopeCoversChannel('ALL', 'EMAIL')).toBe(true)
    expect(scopeCoversChannel('ALL', 'WHATSAPP')).toBe(true)
    expect(scopeCoversChannel('EMAIL', 'EMAIL')).toBe(true)
    expect(scopeCoversChannel('EMAIL', 'WHATSAPP')).toBe(false)
    expect(scopeCoversChannel('WHATSAPP', 'EMAIL')).toBe(false)
  })
})
