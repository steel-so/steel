import { describe, expect, it } from 'vitest'
import {
  mailingListMembersToCsv,
  parseMailingListCsv,
} from '../crm-mailing-list-csv'

describe('parseMailingListCsv', () => {
  it('should map pt-BR headers, accents and the semicolon delimiter', () => {
    const csv =
      'Nome;E-mail;Empresa;Cidade;UF;Origem;Temperatura;Etapa\n' +
      'Maria;maria@acme.com;Acme;São Paulo;SP;Apollo;Quente;Qualificado\n'
    expect(parseMailingListCsv(csv).members).toEqual([
      {
        name: 'Maria',
        email: 'maria@acme.com',
        company: 'Acme',
        city: 'São Paulo',
        state: 'SP',
        origin: 'Apollo',
        temperature: 'HOT',
        leadStage: 'QUALIFIED',
      },
    ])
  })

  it('should read quoted cells with commas and escaped quotes', () => {
    const csv = 'nome,email,empresa\n"Silva, João",joao@x.com,"A ""B"" Ltda"\n'
    expect(parseMailingListCsv(csv).members[0]).toMatchObject({
      name: 'Silva, João',
      company: 'A "B" Ltda',
    })
  })

  it('should count invalid rows and drop repeated addresses', () => {
    const csv = 'email\na@x.com\nA@X.com\nnot-an-email\n'
    const parsed = parseMailingListCsv(csv)
    expect(parsed.members).toHaveLength(1)
    expect(parsed.duplicates).toBe(1)
    expect(parsed.invalid).toBe(1)
  })

  it('should read a headerless file as one e-mail per line', () => {
    const parsed = parseMailingListCsv('Ana <ana@x.com>\nbia@x.com\n')
    expect(parsed.members).toEqual([
      { email: 'ana@x.com', name: 'Ana' },
      { email: 'bia@x.com' },
    ])
  })

  it('should keep a phone-only row and strip a BOM', () => {
    const parsed = parseMailingListCsv('﻿email,telefone\n,+5511999990000\n')
    expect(parsed.members).toEqual([{ phone: '+5511999990000' }])
  })

  it('should return nothing for an empty file', () => {
    expect(parseMailingListCsv('')).toEqual({
      members: [],
      invalid: 0,
      duplicates: 0,
    })
  })
})

describe('mailingListMembersToCsv', () => {
  const row = {
    name: 'Maria',
    email: 'maria@acme.com',
    phone: '+5511999990000',
    company: 'Acme, Inc',
    city: null,
    state: null,
    origin: null,
    temperature: 'HOT',
    leadStage: null,
    status: 'ACTIVE',
  }

  it('should write a BOM, a header and quote cells that need it', () => {
    const csv = mailingListMembersToCsv([row])
    expect(csv.startsWith('﻿Nome,E-mail,Telefone')).toBe(true)
    expect(csv).toContain('"Acme, Inc"')
    expect(csv).toContain('+5511999990000')
  })

  it('should neutralise spreadsheet formulas but not phone numbers', () => {
    const csv = mailingListMembersToCsv([{ ...row, name: '=HYPERLINK("x")' }])
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
    expect(csv).not.toContain("'+5511")
  })

  it('should round-trip through the parser', () => {
    const parsed = parseMailingListCsv(mailingListMembersToCsv([row]))
    expect(parsed.members[0]).toMatchObject({
      email: 'maria@acme.com',
      company: 'Acme, Inc',
      temperature: 'HOT',
    })
  })
})
