import { describe, expect, it } from 'vitest'
import { normalizeApolloDomain } from '../integrations/apollo-domain'

describe('normalizeApolloDomain', () => {
  it.each([
    ['empresa.com.br', 'empresa.com.br'],
    ['  Empresa.COM.br ', 'empresa.com.br'],
    ['sub.empresa.io', 'sub.empresa.io'],
    ['https://www.empresa.com.br/x', 'empresa.com.br'],
    ['http://empresa.com.br/a/b?c=1#d', 'empresa.com.br'],
    ['www.empresa.com.br', 'empresa.com.br'],
    ['empresa.com.br.', 'empresa.com.br'],
    ['empresa.com.br/pagina', 'empresa.com.br'],
    ['meu-site.xn--p1ai', 'meu-site.xn--p1ai'],
  ])('accepts %s as %s', (input, expected) => {
    expect(normalizeApolloDomain(input)).toBe(expected)
  })

  it.each([
    'nao é dominio',
    'semponto',
    '',
    '   ',
    'empresa .com.br',
    'empresa.c',
    'empresa.123',
    '-empresa.com',
    'empresa-.com',
    'empresa..com',
    'user@empresa.com',
    'empresa.com:8080',
    'http://',
    'ação.com.br',
    '.com',
  ])('rejects %j', (input) => {
    expect(normalizeApolloDomain(input)).toBeNull()
  })
})
