import { describe, expect, it } from 'vitest'
import { blocksToCsv, parseBlockCsv } from '@/src/lib/crm-communication-block/csv'

describe('parseBlockCsv', () => {
  it('reads a headerless list and infers the kind', () => {
    const parsed = parseBlockCsv(
      'Fulano@Empresa.com\n11999990000\n@spam.com\n',
    )
    expect(parsed.invalid).toEqual([])
    expect(parsed.rows.map((row) => [row.kind, row.value])).toEqual([
      ['EMAIL', 'fulano@empresa.com'],
      ['PHONE', '5511999990000'],
      ['DOMAIN', 'spam.com'],
    ])
    expect(parsed.rows[0]).toMatchObject({
      channelScope: 'ALL',
      reason: 'MANUAL',
    })
  })

  it('reads pt-BR headers with semicolons', () => {
    const parsed = parseBlockCsv(
      'valor;tipo;canal;motivo;observacao\nfulano@empresa.com;email;email;complaint;pediu para sair\n',
    )
    expect(parsed.rows).toEqual([
      {
        line: 2,
        kind: 'EMAIL',
        value: 'fulano@empresa.com',
        channelScope: 'EMAIL',
        reason: 'COMPLAINT',
        note: 'pediu para sair',
      },
    ])
  })

  it('counts invalid rows and repeated rows apart', () => {
    const parsed = parseBlockCsv(
      [
        'valor,motivo',
        'a@b.com,MANUAL',
        'A@B.com,MANUAL',
        'isto-nao-e-valido,MANUAL',
        'c@d.com,MOTIVO_QUE_NAO_EXISTE',
      ].join('\n'),
    )
    expect(parsed.rows).toHaveLength(1)
    expect(parsed.duplicatesInFile).toBe(1)
    expect(parsed.invalid.map((row) => row.line)).toEqual([4, 5])
    expect(parsed.invalid[1].error).toBe('Motivo inválido')
  })

  it('handles quoted cells, BOM and blank lines', () => {
    const parsed = parseBlockCsv(
      '﻿valor,observacao\n\n"a@b.com","com, vírgula"\n',
    )
    expect(parsed.rows[0].note).toBe('com, vírgula')
  })

  it('returns nothing for an empty file', () => {
    expect(parseBlockCsv('  \n')).toEqual({
      rows: [],
      invalid: [],
      duplicatesInFile: 0,
    })
  })
})

describe('blocksToCsv', () => {
  it('writes a header and escapes cells', () => {
    const csv = blocksToCsv([
      {
        kind: 'EMAIL',
        value: 'a@b.com',
        channelScope: 'ALL',
        reason: 'MANUAL',
        note: 'disse "não", ok',
        source: 'USER',
        createdAt: '2026-12-01T00:00:00.000Z',
        expiresAt: null,
      },
    ])
    const [header, line] = csv.split('\n')
    expect(header).toBe(
      'tipo,valor,canal,motivo,observacao,origem,criado_em,expira_em',
    )
    expect(line).toBe(
      'EMAIL,a@b.com,ALL,MANUAL,"disse ""não"", ok",USER,2026-12-01T00:00:00.000Z,',
    )
  })

  it('round-trips through the parser', () => {
    const csv = blocksToCsv([
      {
        kind: 'PHONE',
        value: '5511999990000',
        channelScope: 'WHATSAPP',
        reason: 'LEGAL_REQUEST',
        note: null,
        source: 'USER',
        createdAt: '2026-12-01T00:00:00.000Z',
        expiresAt: null,
      },
    ])
    expect(parseBlockCsv(csv).rows).toEqual([
      {
        line: 2,
        kind: 'PHONE',
        value: '5511999990000',
        channelScope: 'WHATSAPP',
        reason: 'LEGAL_REQUEST',
        note: null,
      },
    ])
  })
})
