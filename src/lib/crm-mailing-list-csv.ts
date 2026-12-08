import type {
  MAILING_LIST_LEAD_STAGES,
  MAILING_LIST_TEMPERATURES,
} from '@/src/schemas/crm-mailing-list.schema'

export type MailingListCsvMember = {
  email?: string
  phone?: string
  name?: string
  company?: string
  city?: string
  state?: string
  origin?: string
  temperature?: (typeof MAILING_LIST_TEMPERATURES)[number]
  leadStage?: (typeof MAILING_LIST_LEAD_STAGES)[number]
}

export type MailingListCsvExportRow = {
  name: string | null
  email: string | null
  phone: string | null
  company: string | null
  city: string | null
  state: string | null
  origin: string | null
  temperature: string | null
  leadStage: string | null
  status: string
}

export type ParsedMailingListCsv = {
  members: MailingListCsvMember[]
  invalid: number
  duplicates: number
}

const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/

const HEADER_ALIASES: Record<string, keyof MailingListCsvMember> = {
  email: 'email',
  'e-mail': 'email',
  telefone: 'phone',
  phone: 'phone',
  celular: 'phone',
  whatsapp: 'phone',
  nome: 'name',
  name: 'name',
  empresa: 'company',
  company: 'company',
  cidade: 'city',
  city: 'city',
  estado: 'state',
  uf: 'state',
  state: 'state',
  origem: 'origin',
  origin: 'origin',
  source: 'origin',
  temperatura: 'temperature',
  temperature: 'temperature',
  etapa: 'leadStage',
  stage: 'leadStage',
}

const TEMPERATURE_ALIASES: Record<
  string,
  (typeof MAILING_LIST_TEMPERATURES)[number]
> = {
  cold: 'COLD',
  frio: 'COLD',
  warm: 'WARM',
  morno: 'WARM',
  hot: 'HOT',
  quente: 'HOT',
}

const STAGE_ALIASES: Record<string, (typeof MAILING_LIST_LEAD_STAGES)[number]> =
  {
    received: 'RECEIVED',
    recebido: 'RECEIVED',
    qualified: 'QUALIFIED',
    qualificado: 'QUALIFIED',
    in_service: 'IN_SERVICE',
    'em atendimento': 'IN_SERVICE',
    in_contact: 'IN_SERVICE',
    'em contato': 'IN_SERVICE',
    demo_scheduled: 'DEMO_SCHEDULED',
    'demonstracao agendada': 'DEMO_SCHEDULED',
    demo_done: 'DEMO_DONE',
    'demonstracao realizada': 'DEMO_DONE',
    proposal_sent: 'PROPOSAL_SENT',
    proposal: 'PROPOSAL_SENT',
    proposta: 'PROPOSAL_SENT',
    'proposta enviada': 'PROPOSAL_SENT',
    negotiation: 'NEGOTIATION',
    opportunity: 'NEGOTIATION',
    oportunidade: 'NEGOTIATION',
    'em negociacao': 'NEGOTIATION',
    awaiting_approval: 'AWAITING_APPROVAL',
    'aguardando aprovacao': 'AWAITING_APPROVAL',
    won: 'WON',
    ganho: 'WON',
    'venda realizada': 'WON',
    lost: 'LOST',
    perdido: 'LOST',
    closed: 'LOST',
    fechado: 'LOST',
    'venda perdida': 'LOST',
  }

function detectDelimiter(headerLine: string): string {
  const semicolons = headerLine.split(';').length
  const commas = headerLine.split(',').length
  return semicolons > commas ? ';' : ','
}

/** Splits CSV text into rows of cells, honouring quotes and escaped quotes. */
export function splitCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false

  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (char === '"') {
        quoted = false
      } else {
        cell += char
      }
    } else if (char === '"') {
      quoted = true
    } else if (char === delimiter) {
      row.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += char
    }
  }
  row.push(cell)
  rows.push(row)

  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

function normalizeHeader(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase()
}

/**
 * Reads a contact CSV. With a recognised header row the columns are mapped by
 * name (pt-BR or English); without one, every line is read as a single e-mail
 * (or "Name <email>") like the paste box. Never throws.
 */
export function parseMailingListCsv(text: string): ParsedMailingListCsv {
  const source = text.replace(/^﻿/, '')
  const firstLine = source.split(/\r?\n/, 1)[0] ?? ''
  const rows = splitCsvRows(source, detectDelimiter(firstLine))
  if (rows.length === 0) return { members: [], invalid: 0, duplicates: 0 }

  const headerKeys = rows[0].map(
    (cell) => HEADER_ALIASES[normalizeHeader(cell)],
  )
  const hasHeader = headerKeys.some((key) => key === 'email' || key === 'phone')
  const dataRows = hasHeader ? rows.slice(1) : rows

  const members: MailingListCsvMember[] = []
  const seen = new Set<string>()
  let invalid = 0
  let duplicates = 0

  for (const cells of dataRows) {
    const member: MailingListCsvMember = {}
    if (hasHeader) {
      cells.forEach((raw, index) => {
        const key = headerKeys[index]
        const value = raw.trim()
        if (!key || !value) return
        if (key === 'temperature') {
          const mapped = TEMPERATURE_ALIASES[normalizeHeader(value)]
          if (mapped) member.temperature = mapped
        } else if (key === 'leadStage') {
          const mapped = STAGE_ALIASES[normalizeHeader(value)]
          if (mapped) member.leadStage = mapped
        } else {
          member[key] = value
        }
      })
    } else {
      const token = cells[0]?.trim() ?? ''
      const named = /^(.*?)<\s*([^<>\s]+)\s*>$/.exec(token)
      member.email = (named ? named[2] : token).trim()
      const name = named?.[1].trim()
      if (name) member.name = name
    }

    if (member.email && !EMAIL_RE.test(member.email)) {
      if (!member.phone) {
        invalid++
        continue
      }
      member.email = undefined
    }
    if (!member.email && !member.phone) {
      invalid++
      continue
    }

    const key = (member.email ?? member.phone ?? '').toLowerCase()
    if (seen.has(key)) {
      duplicates++
      continue
    }
    seen.add(key)
    members.push(member)
  }

  return { members, invalid, duplicates }
}

export const MAILING_LIST_CSV_HEADER = [
  'Nome',
  'E-mail',
  'Telefone',
  'Empresa',
  'Cidade',
  'Estado',
  'Origem',
  'Temperatura',
  'Etapa',
  'Status',
] as const

function escapeCell(value: string | null): string {
  const text = value ?? ''
  // Cells that start with a formula character are neutralised for Excel;
  // a phone such as "+55 11 99999-0000" is not a formula.
  const isPhoneLike = /^[+-][\d\s().-]+$/.test(text)
  const safe = /^[=+\-@]/.test(text) && !isPhoneLike ? `'${text}` : text
  return /[",;\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** Serialises members to CSV (UTF-8 BOM so Excel opens accents correctly). */
export function mailingListMembersToCsv(
  rows: MailingListCsvExportRow[],
): string {
  const lines = [MAILING_LIST_CSV_HEADER.join(',')]
  for (const row of rows) {
    lines.push(
      [
        row.name,
        row.email,
        row.phone,
        row.company,
        row.city,
        row.state,
        row.origin,
        row.temperature,
        row.leadStage,
        row.status,
      ]
        .map(escapeCell)
        .join(','),
    )
  }
  return `﻿${lines.join('\r\n')}\r\n`
}
