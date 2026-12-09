import type { TimelineJson } from './types'

export const MASK = '••••••'

/** Fields whose values never leave the server: ids, tokens, secrets. */
const SENSITIVE_FIELD =
  /(cnpj|cpf|document|token|secret|password|api_?key|hash)/i

export function isSensitiveField(field: string): boolean {
  return SENSITIVE_FIELD.test(field)
}

/** `12345678000190` -> `••••••0190`: enough to recognize it, not to use it. */
export function maskValue(value: TimelineJson): TimelineJson {
  if (value === null || value === undefined) return null
  if (Array.isArray(value)) return value.map(maskValue)
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return text.length > 4 ? `${MASK}${text.slice(-4)}` : MASK
}

export const FIELD_LABELS: Record<string, string> = {
  name: 'Nome',
  emails: 'E-mails',
  phones: 'Telefones',
  company: 'Empresa',
  companyId: 'Empresa vinculada',
  jobTitle: 'Cargo',
  city: 'Cidade',
  linkedin: 'LinkedIn',
  source: 'Origem',
  channel: 'Canal',
  campaign: 'Campanha',
  stage: 'Etapa',
  state: 'UF',
  segment: 'Segmento',
  website: 'Site',
  productId: 'Produto',
  lossReason: 'Motivo da perda',
  stageId: 'Etapa',
  score: 'Score',
  ownerId: 'Responsável',
  accountOwnerId: 'Responsável pela conta',
  amount: 'Valor',
  probability: 'Probabilidade',
  closeDate: 'Previsão de fechamento',
  pointOfContactId: 'Contato principal',
  pipelineId: 'Funil',
  cnpj: 'CNPJ',
  domain: 'Domínio',
  employees: 'Funcionários',
  address: 'Endereço',
  arr: 'Receita recorrente anual',
  icp: 'Perfil ideal de cliente',
  legalName: 'Razão social',
  tradeName: 'Nome fantasia',
  size: 'Porte',
  deletedAt: 'Removido em',
  closeResult: 'Resultado do fechamento',
  lostReason: 'Motivo da perda',
  lostNote: 'Observação da perda',
  closedAmount: 'Valor fechado',
  closedAt: 'Fechado em',
  retryAt: 'Retomar em',
  broadcastOptedOutAt: 'Descadastro de transmissões',
  broadcastOptOutSource: 'Origem do descadastro',
  reason: 'Motivo',
  origin: 'Origem do bloqueio',
  status: 'Status',
  stopReason: 'Motivo da parada',
  interestLevel: 'Nível de interesse',
  consentAt: 'Consentimento em',
  list: 'Lista',
  email: 'E-mail',
  referrer: 'Referência',
  decisionMakerRole: 'Papel na decisão',
}

const VALUE_LABELS: Record<string, Record<string, string>> = {
  origin: { STEEL: 'Steel', PROVIDER: 'Provedor do WhatsApp' },
  source: {
    KEYWORD: 'Palavra-chave',
    AI: 'IA',
    MANUAL: 'Manual',
    PROVIDER: 'Provedor do WhatsApp',
    DISQUALIFIED: 'Desqualificado',
  },
  broadcastOptOutSource: {
    KEYWORD: 'Palavra-chave',
    AI: 'IA',
    MANUAL: 'Manual',
  },
}

export function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field
}

export interface FieldChange {
  field: string
  label: string
  before: TimelineJson
  after: TimelineJson
}

/** Prisma values to plain JSON: dates as ISO, Decimal as string. */
export function toTimelineJson(value: unknown): TimelineJson {
  if (value === null || value === undefined) return null
  if (value instanceof Date) return value.toISOString()
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value
  }
  if (typeof value === 'bigint') return value.toString()
  if (Array.isArray(value)) return value.map(toTimelineJson)
  if (typeof value === 'object') {
    const candidate = value as { toFixed?: unknown; toString: () => string }
    // Prisma.Decimal
    if (typeof candidate.toFixed === 'function') return candidate.toString()
    const out: Record<string, TimelineJson> = {}
    for (const [key, inner] of Object.entries(value)) {
      out[key] = toTimelineJson(inner)
    }
    return out
  }
  return String(value)
}

/** Masks sensitive keys of a stored snapshot (defense in depth on read). */
export function maskSnapshot(value: TimelineJson | null): TimelineJson | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return value
  }
  const out: Record<string, TimelineJson> = {}
  for (const [key, inner] of Object.entries(value)) {
    out[key] =
      isSensitiveField(key) && !String(inner).startsWith(MASK)
        ? maskValue(inner)
        : inner
  }
  return out
}

function sameValue(a: TimelineJson, b: TimelineJson): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Field-level difference between two snapshots. Only `fields` are compared
 * (the capture list of the model), a missing key counts as null, sensitive
 * fields come back masked on both sides.
 */
export function diffFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: readonly string[],
): FieldChange[] {
  const changes: FieldChange[] = []
  for (const field of fields) {
    const previous = toTimelineJson(before[field])
    const current = toTimelineJson(after[field])
    if (sameValue(previous, current)) continue
    const sensitive = isSensitiveField(field)
    changes.push({
      field,
      label: fieldLabel(field),
      before: sensitive ? maskValue(previous) : previous,
      after: sensitive ? maskValue(current) : current,
    })
  }
  return changes
}

/** Readable text of a value for the diff view and the CSV. */
export function formatValue(value: TimelineJson | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não'
  if (typeof value === 'number') return String(value)
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) {
      return formatDateTimeSp(new Date(value))
    }
    return value
  }
  if (Array.isArray(value)) {
    return value.length === 0
      ? '—'
      : value.map((v) => formatValue(v)).join(', ')
  }
  return Object.entries(value)
    .map(([key, inner]) => `${fieldLabel(key)}: ${formatValue(inner)}`)
    .join('; ')
}

const SP_FORMAT = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

/** `dd/MM/yyyy HH:mm` in America/Sao_Paulo (the stored value is UTC). */
export function formatDateTimeSp(date: Date): string {
  if (Number.isNaN(date.getTime())) return '—'
  return SP_FORMAT.format(date).replace(',', '')
}

function formatFieldValue(
  field: string,
  value: TimelineJson | undefined,
): string {
  if (typeof value === 'string') {
    const translated = VALUE_LABELS[field]?.[value]
    if (translated) return translated
  }
  return formatValue(value)
}

/** `Cargo: Gerente → Diretor` lines of a before/after pair. */
export function describeDiff(
  before: TimelineJson | null,
  after: TimelineJson | null,
): { label: string; before: string; after: string }[] {
  const isMap = (v: TimelineJson | null): v is { [k: string]: TimelineJson } =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
  const b = isMap(before) ? before : {}
  const a = isMap(after) ? after : {}
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])]
  return keys.map((key) => ({
    label: fieldLabel(key),
    before: formatFieldValue(key, b[key]),
    after: formatFieldValue(key, a[key]),
  }))
}
