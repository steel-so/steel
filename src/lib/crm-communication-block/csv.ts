import {
  type BlockKind,
  type BlockScope,
  inferBlockKind,
  normalizeBlockValue,
} from './normalize'

export const BLOCK_REASONS = [
  'MANUAL',
  'COMPLAINT',
  'LEGAL_REQUEST',
  'OPT_OUT',
  'HARD_BOUNCE',
  'COMPETITOR',
  'DO_NOT_CONTACT',
  'OTHER',
] as const
export type BlockReasonValue = (typeof BLOCK_REASONS)[number]

export interface ParsedBlockRow {
  line: number
  kind: BlockKind
  value: string
  channelScope: BlockScope
  reason: BlockReasonValue
  note: string | null
}

export interface InvalidBlockRow {
  line: number
  raw: string
  error: string
}

export interface ParsedBlockCsv {
  rows: ParsedBlockRow[]
  invalid: InvalidBlockRow[]
  /** Rows repeating a target already seen earlier in the same file. */
  duplicatesInFile: number
}

const HEADER_ALIASES: Record<string, string> = {
  valor: 'value',
  value: 'value',
  email: 'value',
  'e-mail': 'value',
  telefone: 'value',
  phone: 'value',
  dominio: 'value',
  domínio: 'value',
  tipo: 'kind',
  kind: 'kind',
  canal: 'scope',
  scope: 'scope',
  motivo: 'reason',
  reason: 'reason',
  observacao: 'note',
  observação: 'note',
  nota: 'note',
  note: 'note',
}

const KIND_ALIASES: Record<string, BlockKind> = {
  email: 'EMAIL',
  'e-mail': 'EMAIL',
  phone: 'PHONE',
  telefone: 'PHONE',
  domain: 'DOMAIN',
  dominio: 'DOMAIN',
  domínio: 'DOMAIN',
}

const SCOPE_ALIASES: Record<string, BlockScope> = {
  all: 'ALL',
  todos: 'ALL',
  email: 'EMAIL',
  'e-mail': 'EMAIL',
  whatsapp: 'WHATSAPP',
}

function splitLine(line: string, delimiter: string): string[] {
  const cells: string[] = []
  let current = ''
  let quoted = false
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"'
        index += 1
      } else {
        quoted = !quoted
      }
    } else if (char === delimiter && !quoted) {
      cells.push(current)
      current = ''
    } else {
      current += char
    }
  }
  cells.push(current)
  return cells.map((cell) => cell.trim())
}

/**
 * Parses the blocklist CSV. Columns are matched by header (pt-BR or EN);
 * without a header the first column is the value and its kind is inferred.
 * Pure: the caller decides what to do with the invalid rows.
 */
export function parseBlockCsv(text: string): ParsedBlockCsv {
  const lines = text
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .map((line, index) => ({ line: index + 1, text: line }))
    .filter((entry) => entry.text.trim() !== '')
  const result: ParsedBlockCsv = { rows: [], invalid: [], duplicatesInFile: 0 }
  if (lines.length === 0) return result

  const delimiter = lines[0].text.includes(';') ? ';' : ','
  const firstCells = splitLine(lines[0].text, delimiter)
  const named = firstCells.map(
    (cell) => HEADER_ALIASES[cell.toLowerCase()] ?? null,
  )
  const hasHeader = named.includes('value')
  const columns = hasHeader ? named : ['value', 'reason', 'note']
  const body = hasHeader ? lines.slice(1) : lines
  const seen = new Set<string>()

  for (const entry of body) {
    const cells = splitLine(entry.text, delimiter)
    const pick = (name: string) => {
      const at = columns.indexOf(name)
      return at >= 0 ? (cells[at] ?? '') : ''
    }
    const rawValue = pick('value')
    const rawKind = pick('kind').toLowerCase()
    const kind = rawKind ? KIND_ALIASES[rawKind] : inferBlockKind(rawValue)
    const value = kind ? normalizeBlockValue(kind, rawValue) : null
    if (!kind || !value) {
      result.invalid.push({
        line: entry.line,
        raw: entry.text,
        error: 'Valor inválido',
      })
      continue
    }
    const rawScope = pick('scope').toLowerCase()
    const channelScope = rawScope ? SCOPE_ALIASES[rawScope] : 'ALL'
    const rawReason = pick('reason').toUpperCase().replace(/[\s-]/g, '_')
    const reason = rawReason
      ? (BLOCK_REASONS as readonly string[]).includes(rawReason)
        ? (rawReason as BlockReasonValue)
        : null
      : 'MANUAL'
    if (!channelScope || !reason) {
      result.invalid.push({
        line: entry.line,
        raw: entry.text,
        error: !channelScope ? 'Canal inválido' : 'Motivo inválido',
      })
      continue
    }
    const key = `${kind}|${value}|${channelScope}`
    if (seen.has(key)) {
      result.duplicatesInFile += 1
      continue
    }
    seen.add(key)
    result.rows.push({
      line: entry.line,
      kind,
      value,
      channelScope,
      reason,
      note: pick('note') || null,
    })
  }
  return result
}

function escapeCell(value: string): string {
  return /[",;\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

export function blocksToCsv(
  blocks: {
    kind: string
    value: string
    channelScope: string
    reason: string
    note: string | null
    source: string
    createdAt: string
    expiresAt: string | null
  }[],
): string {
  const header = 'tipo,valor,canal,motivo,observacao,origem,criado_em,expira_em'
  const lines = blocks.map((block) =>
    [
      block.kind,
      block.value,
      block.channelScope,
      block.reason,
      block.note ?? '',
      block.source,
      block.createdAt,
      block.expiresAt ?? '',
    ]
      .map(escapeCell)
      .join(','),
  )
  return [header, ...lines].join('\n')
}
