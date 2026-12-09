import { VIEW_SOURCE_FIELDS } from '@/app/_components/crm/dashboard/widget-meta'
import { applyOperation } from '@/src/lib/calculated-indicator'
import { CRM_LEAD_STAGE_LABELS } from '@/src/lib/crm-funnel'
import {
  WA_BROADCAST_STATUS_LABELS,
  WA_CONVERSATION_STATUS_LABELS,
} from '@/src/lib/whatsapp/status-labels'
import type {
  Aggregation,
  CalculatedConfig,
  CalculatedOperand,
  ChartConfig,
  ChartSource,
  DateBucket,
  Period,
  ViewConfig,
  ViewSource,
} from '@/src/schemas/crm-dashboard.schema'
import type { CrmDashboardLookupsDTO } from '@/types/crm-dashboard'

export type Row = Record<string, unknown>
type Filter = ViewConfig['filters'][number]

const dateFmt = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T/.test(value)
}

/** Valor de uma célula como texto legível (para tabela e categorias). */
export function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (Array.isArray(value)) return value.length ? value.join(', ') : '—'
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não'
  if (typeof value === 'string' && isIsoDate(value)) {
    return dateFmt.format(new Date(value))
  }
  return String(value)
}

/* ------------------------------ nomes dos ids ------------------------------ */

/** Campo → (id → nome): resolve `stageId`, `ownerId`… para exibição. */
export type RefLabels = Record<string, Map<string, string>>

/** Rótulos fixos de enums que aparecem crus nas linhas. */
const LEAD_STAGE_LABELS: [string, string][] = Object.entries(
  CRM_LEAD_STAGE_LABELS,
)

const TEMPERATURE_LABELS: [string, string][] = [
  ['COLD', 'Frio'],
  ['WARM', 'Morno'],
  ['HOT', 'Quente'],
  ['QUALIFIED', 'Qualificado'],
]

const CLOSE_RESULT_LABELS: [string, string][] = [
  ['WON', CRM_LEAD_STAGE_LABELS.WON],
  ['LOST', CRM_LEAD_STAGE_LABELS.LOST],
]

const BOOLEAN_LABELS: [string, string][] = [
  ['true', 'Sim'],
  ['false', 'Não'],
]

const BOOLEAN_FIELD = /^(is|has)[A-Z]/
const BOOLEAN_FIELD_KEYS = new Set(['aiActive', 'aiHandoff', 'autoRenews'])

/**
 * Rótulos pt-BR dos enums conhecidos de um campo, para o filtro oferecer uma
 * lista em vez de texto livre. `null` quando o campo não tem enum conhecido.
 */
export function filterOptionsOf(
  source: ChartSource | ViewSource,
  field: string,
): { value: string; label: string }[] | null {
  let entries: [string, string][] | null = null
  if (BOOLEAN_FIELD.test(field) || BOOLEAN_FIELD_KEYS.has(field)) {
    entries = BOOLEAN_LABELS
  } else if (field === 'temperature') {
    entries = TEMPERATURE_LABELS
  } else if (field === 'closeResult') {
    entries = CLOSE_RESULT_LABELS
  } else if (field === 'stage' && source === 'leads') {
    entries = LEAD_STAGE_LABELS
  } else if (field === 'status' && SOURCE_STATUS_LABELS[source]) {
    entries = Object.entries(SOURCE_STATUS_LABELS[source] ?? {})
  }
  return entries?.map(([value, label]) => ({ value, label })) ?? null
}

/**
 * Status cru (enum do banco) das fontes antigas do WhatsApp. Por fonte, não
 * global: `IN_PROGRESS` é "Em atendimento" numa conversa e outra coisa numa
 * tarefa.
 */
const SOURCE_STATUS_LABELS: Partial<
  Record<ChartSource | ViewSource, Record<string, string>>
> = {
  'whatsapp-conversations': WA_CONVERSATION_STATUS_LABELS,
  'whatsapp-broadcasts': WA_BROADCAST_STATUS_LABELS,
}

/**
 * Mapas de nome por campo a partir dos lookups do workspace. Os campos de
 * pessoa (`ownerId`, `assigneeId`, `assignedUserId`…) usam os membros; um id
 * sem membro (quem saiu do workspace) continua aparecendo cru. Os status das
 * fontes do WhatsApp não precisam de lookups: o rótulo vem da `source`.
 */
export function refLabelsOf(
  lookups: CrmDashboardLookupsDTO | null | undefined,
  source?: ChartSource | ViewSource,
): RefLabels {
  const status = source ? SOURCE_STATUS_LABELS[source] : undefined
  const statusLabels: RefLabels = status
    ? { status: new Map(Object.entries(status)) }
    : {}
  if (!lookups) return statusLabels
  const users = new Map(lookups.users.map((user) => [user.id, user.name]))
  return {
    ...statusLabels,
    assignedUserId: users,
    stageId: new Map(lookups.stages.map((stage) => [stage.id, stage.name])),
    pipelineId: new Map(lookups.pipelines.map((p) => [p.id, p.name])),
    ownerId: users,
    assigneeId: users,
    responsibleId: users,
    createdById: users,
    updatedById: users,
    stage: new Map(LEAD_STAGE_LABELS),
    temperature: new Map(TEMPERATURE_LABELS),
    closeResult: new Map(CLOSE_RESULT_LABELS),
  }
}

/** Texto de uma célula, trocando ids conhecidos pelo nome. */
export function formatCell(
  field: string,
  value: unknown,
  labels?: RefLabels,
): string {
  const unit = DURATION_FIELD_SECONDS[field]
  if (unit !== undefined && typeof value === 'number') {
    return formatDurationValue(value, unit)
  }
  if (typeof value === 'string') {
    const label = labels?.[field]?.get(value)
    if (label) return label
  }
  return formatValue(value)
}

/** Minúsculas sem acento: "Não" e "nao" valem o mesmo na digitação. */
function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

const STATIC_LABELS: Record<string, Map<string, string>> = {
  temperature: new Map(TEMPERATURE_LABELS),
  closeResult: new Map(CLOSE_RESULT_LABELS),
}

/**
 * Textos pelos quais o valor da linha pode ser chamado: o valor cru, o nome do
 * id ou do enum (pt-BR) e "sim"/"não" para booleanos.
 */
function filterCandidates(
  field: string,
  raw: unknown,
  labels?: RefLabels,
): string[] {
  const text = Array.isArray(raw) ? raw.join(' ') : String(raw ?? '')
  const out = [normalizeText(text)]
  if (Array.isArray(raw)) {
    out.push(...raw.map((item) => normalizeText(String(item ?? ''))))
  } else if (typeof raw === 'string') {
    const label = labels?.[field]?.get(raw) ?? STATIC_LABELS[field]?.get(raw)
    if (label) out.push(normalizeText(label))
  } else if (typeof raw === 'boolean') {
    out.push(raw ? 'sim' : 'nao')
  }
  return out
}

export function passesFilters(
  row: Row,
  filters: Filter[],
  labels?: RefLabels,
): boolean {
  return filters.every((filter) => {
    const raw = row[filter.field]
    const text = Array.isArray(raw) ? raw.join(' ') : String(raw ?? '')
    const needle = normalizeText(filter.value ?? '')
    const candidates = filterCandidates(filter.field, raw, labels)
    switch (filter.operator) {
      case 'contains':
        return candidates.some((c) => c.includes(needle))
      case 'equals':
        return candidates.some((c) => c === needle)
      case 'not_equals':
        return !candidates.some((c) => c === needle)
      case 'is_empty':
        return raw === null || raw === undefined || text === ''
      case 'is_not_empty':
        return raw !== null && raw !== undefined && text !== ''
      default:
        return true
    }
  })
}

function compareCells(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR', {
    numeric: true,
  })
}

/** Ordena por campos; números comparam como números, vazios vão para o fim. */
export function sortRows(rows: Row[], config: ViewConfig): Row[] {
  if (config.sort.length === 0) return rows
  return [...rows].sort((a, b) => {
    for (const { field, direction } of config.sort) {
      const aEmpty = a[field] === null || a[field] === undefined
      const bEmpty = b[field] === null || b[field] === undefined
      if (aEmpty !== bEmpty) return aEmpty ? 1 : -1
      const cmp = compareCells(a[field], b[field])
      if (cmp !== 0) return direction === 'asc' ? cmp : -cmp
    }
    return 0
  })
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

const SENTIMENT_POSITIVE_THRESHOLD = 0.2
const SENTIMENT_NEGATIVE_THRESHOLD = -0.2

function sentimentLabelFor(score: unknown): string {
  const n = toNumber(score)
  if (n === null) return 'Sem classificação'
  if (n >= SENTIMENT_POSITIVE_THRESHOLD) return 'Positivo'
  if (n <= SENTIMENT_NEGATIVE_THRESHOLD) return 'Negativo'
  return 'Neutro'
}

/**
 * Enriquece as linhas com campos calculados no cliente (não vêm do DTO da
 * API). Hoje só a faixa de sentimento das conversas de WhatsApp, derivada de
 * `avgSentimentScore` — que já é calculado pelo job de análise de sentimento
 * (src/lib/queue/processors/whatsapp-sentiment.ts), aqui só é bucketizado
 * para virar categoria de gráfico/tabela. As fontes do ServiceDesk já vêm
 * com os campos derivados do servidor.
 */
export function withDerivedFields(
  source: ChartSource | ViewSource,
  rows: Row[],
): Row[] {
  if (source !== 'whatsapp-conversations') return rows
  return rows.map((row) => ({
    ...row,
    sentimentLabel: sentimentLabelFor(row.avgSentimentScore),
  }))
}

export const SINGLE_SERIES = 'Total'
const EMPTY_VALUE = '—'

/** Nome descritivo de um valor vazio do campo: "Sem origem", nunca "—". */
export function emptyValueLabel(
  source: ChartSource | ViewSource,
  field: string,
): string {
  const fields = (
    VIEW_SOURCE_FIELDS as Partial<
      Record<string, { key: string; label: string }[]>
    >
  )[source]
  const label = fields?.find((item) => item.key === field)?.label
  return label ? `Sem ${label.toLowerCase()}` : 'Sem valor'
}
const DAY_MS = 86_400_000

/* --------------------------------- período --------------------------------- */

function startOfLocalDay(at: Date): Date {
  return new Date(at.getFullYear(), at.getMonth(), at.getDate())
}

/** Início da janela de `period` (fuso do navegador). */
export function periodStart(period: Period, now: Date = new Date()): Date {
  switch (period) {
    case 'today':
      return startOfLocalDay(now)
    case '7d':
      return new Date(now.getTime() - 7 * DAY_MS)
    case '30d':
      return new Date(now.getTime() - 30 * DAY_MS)
    case '90d':
      return new Date(now.getTime() - 90 * DAY_MS)
    case 'month':
      return new Date(now.getFullYear(), now.getMonth(), 1)
    case 'year':
      return new Date(now.getFullYear(), 0, 1)
  }
}

type WindowConfig = {
  period?: Period
  periodField?: string
  source?: ChartSource | ViewSource
}

function defaultDateField(source?: ChartSource | ViewSource): string {
  return source === 'socials' ? 'date' : 'createdAt'
}

function toTime(value: unknown): number | null {
  if (typeof value !== 'string' && !(value instanceof Date)) return null
  const t = new Date(value).getTime()
  return Number.isNaN(t) ? null : t
}

/** Linhas cuja data (`periodField`, padrão `createdAt`) cai no período. */
export function applyPeriod(
  rows: Row[],
  config: WindowConfig,
  now: Date = new Date(),
): Row[] {
  if (!config.period) return rows
  const field = config.periodField || defaultDateField(config.source)
  const from = periodStart(config.period, now).getTime()
  const to = now.getTime()
  return rows.filter((row) => {
    const t = toTime(row[field])
    return t !== null && t >= from && t <= to
  })
}

/* ----------------------------- baldes de data ------------------------------ */

const monthFmt = new Intl.DateTimeFormat('pt-BR', {
  month: 'short',
  year: 'numeric',
})
const dayFmt = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
})

function isoKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${dd}`
}

/**
 * Chave ordenável + rótulo do balde (dia, semana iniciando na segunda, mês)
 * de uma data. `null` quando o valor não é data.
 */
export function dateBucketOf(
  value: unknown,
  bucket: DateBucket,
): { key: string; label: string } | null {
  const t = toTime(value)
  if (t === null) return null
  const day = startOfLocalDay(new Date(t))
  if (bucket === 'month') {
    const first = new Date(day.getFullYear(), day.getMonth(), 1)
    return { key: isoKey(first), label: monthFmt.format(first) }
  }
  if (bucket === 'week') {
    const offset = (day.getDay() + 6) % 7
    const monday = new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate() - offset,
    )
    return { key: isoKey(monday), label: `Sem. ${dayFmt.format(monday)}` }
  }
  return { key: isoKey(day), label: dayFmt.format(day) }
}

/* -------------------------------- agregação -------------------------------- */

type Acc = {
  count: number
  numbers: number
  sum: number
  min: number
  max: number
}

function newAcc(): Acc {
  return {
    count: 0,
    numbers: 0,
    sum: 0,
    min: Number.POSITIVE_INFINITY,
    max: Number.NEGATIVE_INFINITY,
  }
}

function push(acc: Acc, value: number | null) {
  acc.count += 1
  if (value === null) return
  acc.numbers += 1
  acc.sum += value
  if (value < acc.min) acc.min = value
  if (value > acc.max) acc.max = value
}

type Mode = Exclude<Aggregation, 'auto'>

/**
 * Modo efetivo: `auto` (legado) soma o campo de valor quando há número nele,
 * senão conta. Sem campo de valor, qualquer modo vira contagem.
 */
function effectiveAggregation(
  config: Pick<ChartConfig, 'aggregation' | 'yField'>,
  rows: Row[],
): Mode {
  const mode = config.aggregation ?? 'auto'
  if (!config.yField) return 'count'
  if (mode !== 'auto') return mode
  const field = config.yField
  return rows.some((row) => toNumber(row[field]) !== null) ? 'sum' : 'count'
}

function resultOf(acc: Acc, mode: Mode): number {
  switch (mode) {
    case 'count':
      return acc.count
    case 'sum':
      return acc.sum
    case 'avg':
      return acc.numbers === 0 ? 0 : acc.sum / acc.numbers
    case 'min':
      return acc.numbers === 0 ? 0 : acc.min
    case 'max':
      return acc.numbers === 0 ? 0 : acc.max
  }
}

function seriesLabelOf(
  config: ChartConfig,
  raw: unknown,
  labels?: RefLabels,
): string {
  const text = formatCell(config.groupBy as string, raw, labels).trim()
  return text === '' || text === EMPTY_VALUE
    ? emptyValueLabel(config.source, config.groupBy as string)
    : text
}

function categoryLabelOf(
  config: ChartConfig,
  xField: string,
  raw: unknown,
  labels?: RefLabels,
): string {
  const text = formatCell(xField, raw, labels)
  return text === EMPTY_VALUE ? emptyValueLabel(config.source, xField) : text
}

export type ChartData = {
  categories: string[]
  seriesKeys: string[]
  valueAt: (category: string, series: string) => number
  totalOf: (category: string) => number
}

/**
 * Agrega registros conforme a config do chart: filtros → período →
 * categoria (com balde de data opcional) × série → valor (`aggregation`).
 * Datas em balde saem em ordem cronológica quando não há outra ordenação.
 */
export function aggregateChart(
  rows: Row[],
  config: ChartConfig,
  now: Date = new Date(),
  labels?: RefLabels,
): ChartData {
  const empty: ChartData = {
    categories: [],
    seriesKeys: [],
    valueAt: () => 0,
    totalOf: () => 0,
  }
  if (!config.xField) return empty
  const xField = config.xField

  const filtered = applyPeriod(
    rows.filter((row) => passesFilters(row, config.filters, labels)),
    config,
    now,
  )
  const mode = effectiveAggregation(config, filtered)

  const order: string[] = []
  const sortKey = new Map<string, string>()
  const accs = new Map<string, Map<string, Acc>>()
  const seriesSet = new Set<string>()

  for (const row of filtered) {
    const raw = row[xField]
    const bucket = config.dateBucket
      ? dateBucketOf(raw, config.dateBucket)
      : null
    if (config.dateBucket && !bucket) continue
    const category = bucket
      ? bucket.label
      : categoryLabelOf(config, xField, raw, labels)
    const series = config.groupBy
      ? seriesLabelOf(config, row[config.groupBy], labels)
      : SINGLE_SERIES
    seriesSet.add(series)
    let inner = accs.get(category)
    if (!inner) {
      inner = new Map()
      accs.set(category, inner)
      order.push(category)
      if (bucket) sortKey.set(category, bucket.key)
    }
    const acc = inner.get(series) ?? newAcc()
    push(acc, config.yField ? toNumber(row[config.yField]) : null)
    inner.set(series, acc)
  }

  const values = new Map<string, Map<string, number>>()
  for (const [category, inner] of accs) {
    const out = new Map<string, number>()
    for (const [series, acc] of inner) out.set(series, resultOf(acc, mode))
    values.set(category, out)
  }

  const totalOf = (category: string): number => {
    const inner = values.get(category)
    if (!inner) return 0
    let sum = 0
    for (const v of inner.values()) sum += v
    return sum
  }

  let categories = [...order]
  if (config.ySort !== 'none') {
    categories.sort((a, b) =>
      config.ySort === 'asc'
        ? totalOf(a) - totalOf(b)
        : totalOf(b) - totalOf(a),
    )
  } else if (config.xSort !== 'none') {
    categories.sort((a, b) => {
      const cmp = (sortKey.get(a) ?? a).localeCompare(
        sortKey.get(b) ?? b,
        'pt-BR',
        { numeric: true },
      )
      return config.xSort === 'asc' ? cmp : -cmp
    })
  } else if (config.dateBucket) {
    categories.sort((a, b) =>
      (sortKey.get(a) ?? '').localeCompare(sortKey.get(b) ?? ''),
    )
  }

  if (config.omitZero || config.hideEmpty) {
    categories = categories.filter((c) => totalOf(c) !== 0)
  }
  if (config.limit) categories = categories.slice(0, config.limit)

  if (config.cumulative) {
    const running = new Map<string, number>()
    for (const category of categories) {
      const inner = values.get(category) as Map<string, number>
      for (const series of seriesSet) {
        const next = (inner.get(series) ?? 0) + (running.get(series) ?? 0)
        running.set(series, next)
        inner.set(series, next)
      }
    }
  }

  return {
    categories,
    seriesKeys: [...seriesSet],
    valueAt: (category, series) => values.get(category)?.get(series) ?? 0,
    totalOf,
  }
}

const MAX_INTEGER_TICKS = 6

/**
 * Marcas inteiras do eixo de valores de contagens (0, 1, 2…, nunca 0,2 0,4).
 * `null` quando o eixo mostra outra coisa: algum valor fracionário (média,
 * soma de moeda) ou duração.
 */
export function integerTicks(
  data: Pick<ChartData, 'categories' | 'seriesKeys' | 'valueAt' | 'totalOf'>,
  stacked: boolean,
): number[] | null {
  let max = 0
  for (const category of data.categories) {
    for (const series of data.seriesKeys) {
      const value = data.valueAt(category, series)
      if (!Number.isInteger(value)) return null
      max = Math.max(max, value)
    }
    if (stacked) max = Math.max(max, data.totalOf(category))
  }
  const step = Math.max(1, Math.ceil(max / (MAX_INTEGER_TICKS - 1)))
  const ticks: number[] = []
  for (let tick = 0; tick <= max + step - 1; tick += step) {
    ticks.push(tick)
    if (tick >= max) break
  }
  return ticks
}

/** Valor único das linhas conforme o modo de agregação. */
function reduceRows(
  rows: Row[],
  config: Pick<ChartConfig, 'aggregation' | 'yField'>,
): number {
  const mode = effectiveAggregation(config, rows)
  const acc = newAcc()
  for (const row of rows) {
    push(acc, config.yField ? toNumber(row[config.yField]) : null)
  }
  return resultOf(acc, mode)
}

/** Valor único do widget "aggregate" (filtros + período + agregação). */
export function aggregateTotal(
  rows: Row[],
  config: ChartConfig,
  now: Date = new Date(),
  labels?: RefLabels,
): number {
  const filtered = applyPeriod(
    rows.filter((row) => passesFilters(row, config.filters, labels)),
    config,
    now,
  )
  return reduceRows(filtered, config)
}

/* ---------------------------- indicador calculado --------------------------- */

type MetricOperand = Extract<CalculatedOperand, { kind: 'metric' }>

function operandRows(
  operand: MetricOperand,
  rows: Row[],
  now: Date,
  labels?: RefLabels,
): Row[] {
  return applyPeriod(
    rows.filter((row) => passesFilters(row, operand.filters, labels)),
    operand,
    now,
  )
}

function reduceOperand(operand: MetricOperand, rows: Row[]): number {
  return reduceRows(rows, {
    aggregation: operand.aggregation,
    yField: operand.field,
  })
}

/** Valor de um operando: o número fixo, ou a agregação das linhas filtradas. */
export function operandValue(
  operand: CalculatedOperand,
  rows: Row[],
  now: Date = new Date(),
  labels?: RefLabels,
): number {
  if (operand.kind === 'manual') return operand.value
  return reduceOperand(operand, operandRows(operand, rows, now, labels))
}

/** Resultado do indicador (`null` sem resultado, ex.: divisão por zero). */
export function calculatedValue(
  config: CalculatedConfig,
  rowsA: Row[],
  rowsB: Row[],
  now: Date = new Date(),
  labels?: { a?: RefLabels; b?: RefLabels },
): number | null {
  return applyOperation(
    config.operation,
    operandValue(config.a, rowsA, now, labels?.a),
    operandValue(config.b, rowsB, now, labels?.b),
  )
}

function operandSeries(
  operand: MetricOperand,
  rows: Row[],
  bucket: DateBucket,
  now: Date,
  labels?: RefLabels,
): Map<string, { label: string; value: number }> {
  const field = operand.periodField || defaultDateField(operand.source)
  const groups = new Map<string, { label: string; rows: Row[] }>()
  for (const row of operandRows(operand, rows, now, labels)) {
    const found = dateBucketOf(row[field], bucket)
    if (!found) continue
    const group = groups.get(found.key) ?? { label: found.label, rows: [] }
    group.rows.push(row)
    groups.set(found.key, group)
  }
  const series = new Map<string, { label: string; value: number }>()
  for (const [key, group] of groups) {
    series.set(key, {
      label: group.label,
      value: reduceOperand(operand, group.rows),
    })
  }
  return series
}

export type CalculatedPoint = {
  key: string
  label: string
  value: number | null
}

/**
 * O indicador balde a balde (dia, semana ou mês), em ordem cronológica. Cada
 * operando agrupa pelo próprio campo de data; o número fixo vale em todos os
 * baldes. Sem operando medido, não há série.
 */
export function calculatedTrend(
  config: CalculatedConfig,
  rowsA: Row[],
  rowsB: Row[],
  now: Date = new Date(),
  labels?: { a?: RefLabels; b?: RefLabels },
): CalculatedPoint[] {
  const bucket = config.trend
  if (!bucket) return []
  const seriesA =
    config.a.kind === 'metric'
      ? operandSeries(config.a, rowsA, bucket, now, labels?.a)
      : null
  const seriesB =
    config.b.kind === 'metric'
      ? operandSeries(config.b, rowsB, bucket, now, labels?.b)
      : null
  const labelOf = new Map<string, string>()
  for (const series of [seriesA, seriesB]) {
    for (const [key, point] of series ?? []) labelOf.set(key, point.label)
  }
  const manualOf = (operand: CalculatedOperand) =>
    operand.kind === 'manual' ? operand.value : 0
  return [...labelOf.keys()].sort().map((key) => ({
    key,
    label: labelOf.get(key) as string,
    value: applyOperation(
      config.operation,
      seriesA ? (seriesA.get(key)?.value ?? 0) : manualOf(config.a),
      seriesB ? (seriesB.get(key)?.value ?? 0) : manualOf(config.b),
    ),
  }))
}

const COMPARE_RANGE_DAYS: Record<
  NonNullable<ChartConfig['compareRange']>,
  number
> = {
  '7d': 7,
  '30d': 30,
}

export type CompareResult = {
  current: number
  previous: number
  changePct: number | null
}

/**
 * Compara o valor do período atual (`compareRange` dias) com o período
 * imediatamente anterior (mesmo tamanho). `null` quando `compareRange` não
 * está configurado. Campo de data: `periodField`, senão `date` para a fonte
 * "socials" (série diária) e `createdAt` para as demais. Com comparação, o
 * `period` do widget é ignorado (a janela é a da comparação).
 */
export function aggregateCompare(
  rows: Row[],
  config: ChartConfig,
  now: Date = new Date(),
  labels?: RefLabels,
): CompareResult | null {
  if (!config.compareRange) return null

  const dateField = config.periodField || defaultDateField(config.source)
  const days = COMPARE_RANGE_DAYS[config.compareRange]
  const end = now.getTime()
  const currentStart = end - days * DAY_MS
  const previousStart = end - days * 2 * DAY_MS

  const filtered = rows.filter((row) =>
    passesFilters(row, config.filters, labels),
  )
  const currentRows: Row[] = []
  const previousRows: Row[] = []

  for (const row of filtered) {
    const t = toTime(row[dateField])
    if (t === null) continue
    if (t >= currentStart && t <= end) currentRows.push(row)
    else if (t >= previousStart && t < currentStart) previousRows.push(row)
  }

  const current = reduceRows(currentRows, config)
  const previous = reduceRows(previousRows, config)
  const changePct =
    previous === 0 ? null : ((current - previous) / previous) * 100

  return { current, previous, changePct }
}

/**
 * Campos de tempo das fontes e quantos segundos vale cada unidade deles.
 * Todo widget que mostra um desses campos exibe duração (h, d) sozinho.
 */
export const DURATION_FIELD_SECONDS: Record<string, number> = {
  // minutos
  openMinutes: 60,
  waitingMinutes: 60,
  avgResponseMinutes: 60,
  firstResponseMinutes: 60,
  resolutionMinutes: 60,
  durationMinutes: 60,
  resolutionRemainingMinutes: 60,
  firstResponseTargetMinutes: 60,
  resolutionTargetMinutes: 60,
  minutesToPay: 60,
  minutesToRespond: 60,
  minutesToFirstContact: 60,
  sellerResponseMinutes: 60,
  // segundos
  durationSeconds: 1,
  ringSeconds: 1,
  // horas
  resolutionHours: 3600,
  ageHours: 3600,
  leadHours: 3600,
  // dias
  ageDays: 86_400,
  durationDays: 86_400,
  daysFirstContactToProposal: 86_400,
  daysProposalToClose: 86_400,
  cycleDays: 86_400,
  daysToClose: 86_400,
  daysToEnd: 86_400,
  daysToExpire: 86_400,
  daysToSend: 86_400,
  daysToFirstView: 86_400,
  daysToAccept: 86_400,
  daysToPay: 86_400,
}

const SECONDS_PER_DAY = 86_400

/**
 * Segundos por unidade do valor de um widget, ou `null` quando ele é um
 * número comum: campo de tempo conhecido (a menos que a contagem ou o formato
 * "Número" peçam outra coisa) ou formato "Duração" explícito (minutos).
 */
export function durationUnitSeconds(
  config: Pick<ChartConfig, 'valueFormat' | 'yField' | 'aggregation'>,
): number | null {
  if (config.aggregation === 'count' || config.valueFormat === 'number') {
    return null
  }
  const known = config.yField
    ? DURATION_FIELD_SECONDS[config.yField]
    : undefined
  if (known !== undefined) return known
  return config.valueFormat === 'duration' ? 60 : null
}

/**
 * Segundos em texto legível, com as duas maiores unidades: 45 → "45s",
 * 135 → "2min 15s", 2.700 → "45min", 6.858 → "1h 54min", 86.400 → "1d",
 * 1.272.480 → "14d 17h". Valor negativo leva "-" (prazo já estourado).
 */
export function formatDurationSeconds(seconds: number): string {
  const sign = seconds < 0 ? '-' : ''
  const total = Math.round(Math.abs(seconds))
  const days = Math.floor(total / 86_400)
  const hours = Math.floor((total % 86_400) / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const parts: string[] = []
  if (days > 0) {
    parts.push(`${days}d`)
    if (hours > 0) parts.push(`${hours}h`)
  } else if (hours > 0) {
    parts.push(`${hours}h`)
    if (mins > 0) parts.push(`${mins}min`)
  } else if (mins >= 10) {
    parts.push(`${mins}min`)
  } else if (mins > 0) {
    parts.push(`${mins}min`)
    if (secs > 0) parts.push(`${secs}s`)
  } else if (secs > 0) {
    parts.push(`${secs}s`)
  } else {
    parts.push('0min')
  }
  return `${sign}${parts.join(' ')}`
}

/**
 * Dias em texto legível: "3 dias", "1,5 dia". Abaixo de 1 dia vira horas
 * ("5h") e, abaixo de 1 hora, minutos ("20min"); zero é "0 dias".
 */
export function formatDays(days: number): string {
  const sign = days < 0 ? '-' : ''
  const abs = Math.abs(days)
  if (abs >= 1) {
    const text = new Intl.NumberFormat('pt-BR', {
      maximumFractionDigits: 1,
    }).format(abs)
    return `${sign}${text} ${abs >= 2 ? 'dias' : 'dia'}`
  }
  const hours = Math.round(abs * 24)
  if (hours >= 1) return `${sign}${hours}h`
  const mins = Math.round(abs * 1440)
  if (mins >= 1) return `${sign}${mins}min`
  return abs === 0 ? '0 dias' : `${sign}<1min`
}

/** Valor de um campo de tempo na unidade dele (`unitSeconds` por unidade). */
export function formatDurationValue(
  value: number,
  unitSeconds: number,
): string {
  return unitSeconds === SECONDS_PER_DAY
    ? formatDays(value)
    : formatDurationSeconds(value * unitSeconds)
}

/** Minutos em texto legível (ver `formatDurationSeconds`). */
export function formatDurationMinutes(minutes: number): string {
  return formatDurationSeconds(minutes * 60)
}

/**
 * Número formatado em pt-BR. Sem `decimals`: médias com até 1 casa, o resto
 * inteiro quando o valor é inteiro.
 */
export function formatAggregate(
  value: number,
  config: Pick<
    ChartConfig,
    'decimals' | 'aggregation' | 'valueFormat' | 'yField'
  >,
): string {
  const unit = durationUnitSeconds(config)
  if (unit !== null) return formatDurationValue(value, unit)
  if (config.decimals !== undefined) {
    return new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: config.decimals,
      maximumFractionDigits: config.decimals,
    }).format(value)
  }
  return new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits:
      config.aggregation === 'avg' || !Number.isInteger(value) ? 1 : 0,
  }).format(value)
}

/** Período + filtros + ordenação + limite da view (tabela). */
export function viewRows(
  rows: Row[],
  config: ViewConfig,
  now: Date = new Date(),
  labels?: RefLabels,
): Row[] {
  const filtered = applyPeriod(
    rows.filter((row) => passesFilters(row, config.filters, labels)),
    config,
    now,
  )
  const sorted = sortRows(filtered, config)
  return config.limit ? sorted.slice(0, config.limit) : sorted
}
