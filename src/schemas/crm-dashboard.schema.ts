import z from 'zod'
import {
  CALCULATED_FORMATS,
  CALCULATED_OPERATIONS,
} from '@/src/lib/calculated-indicator'
import { SalesConfigSchema } from '@/src/schemas/crm-sales-metrics.schema'
import { CRM_SOCIAL_PLATFORMS } from '@/src/schemas/crm-social.schema'

export const CreateCrmDashboardSchema = z.object({
  title: z.string().min(1, 'Título é obrigatório').max(200),
})

export type CreateCrmDashboardDTO = z.infer<typeof CreateCrmDashboardSchema>

/** A dashboard has 1 to 3 screens (pages). */
export const MAX_DASHBOARD_PAGES = 3

/** A dashboard offers up to 6 viewer filters. */
export const MAX_DASHBOARD_FILTERS = 6

/** Periods a viewer can pick in a `period` filter ("all" is the absence). */
export const DASHBOARD_FILTER_PERIODS = [
  'today',
  '7d',
  '30d',
  'month',
  'year',
] as const

const dashboardFilterShape = {
  /** Unique within the dashboard; names the `f_<key>` URL parameter. */
  key: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_]{1,40}$/, 'Chave inválida'),
  label: z.string().trim().min(1, 'Informe o nome do filtro').max(60),
}

const DashboardPeriodFilterSchema = z.strictObject({
  kind: z.literal('period'),
  ...dashboardFilterShape,
})

const DashboardFieldFilterSchema = z.strictObject({
  kind: z.literal('field'),
  /** Field of the widget sources the viewer filters by. */
  field: z.string().trim().min(1).max(100),
  ...dashboardFilterShape,
})

export const DashboardFilterSchema = z.discriminatedUnion('kind', [
  DashboardPeriodFilterSchema,
  DashboardFieldFilterSchema,
])
export type DashboardFilter = z.infer<typeof DashboardFilterSchema>

export const CrmDashboardSettingsSchema = z.object({
  /** Screen titles; the count is the number of screens. */
  pages: z
    .array(z.string().trim().min(1).max(60))
    .min(1)
    .max(MAX_DASHBOARD_PAGES)
    .default(['Tela 1']),
  /** Filters the viewer applies to every widget; absent = none. */
  filters: z
    .array(DashboardFilterSchema)
    .max(MAX_DASHBOARD_FILTERS)
    .refine(
      (filters) => new Set(filters.map((f) => f.key)).size === filters.length,
      { message: 'Filtros com a mesma chave' },
    )
    .optional(),
})

export type CrmDashboardSettings = z.infer<typeof CrmDashboardSettingsSchema>

/**
 * Settings stored before this field existed (`{}`) or broken: defaults. Broken
 * filters alone drop the filters, not the screens.
 */
export function parseDashboardSettings(value: unknown): CrmDashboardSettings {
  const parsed = CrmDashboardSettingsSchema.safeParse(value ?? {})
  if (parsed.success) return parsed.data
  if (typeof value === 'object' && value !== null) {
    const { filters: _broken, ...rest } = value as Record<string, unknown>
    const withoutFilters = CrmDashboardSettingsSchema.safeParse(rest)
    if (withoutFilters.success) return withoutFilters.data
  }
  return CrmDashboardSettingsSchema.parse({})
}

export const UpdateCrmDashboardSchema = z.object({
  title: z.string().min(1, 'Título é obrigatório').max(200).optional(),
  settings: CrmDashboardSettingsSchema.optional(),
})

export type UpdateCrmDashboardDTO = z.infer<typeof UpdateCrmDashboardSchema>

export const ReorderCrmDashboardsSchema = z.object({
  orderedIds: z.array(z.string()).min(1),
})

export type ReorderCrmDashboardsDTO = z.infer<typeof ReorderCrmDashboardsSchema>

/* ----------------------------- config por tipo widget ---------------------------- */

export const WIDGET_TYPES = [
  'CHART',
  'VIEW',
  'IFRAME',
  'RICH_TEXT',
  'SALES',
] as const
export type WidgetType = (typeof WIDGET_TYPES)[number]

/** Subtipos de chart (botões do topo do painel). */
export const CHART_TYPES = [
  'vertical',
  'horizontal',
  'line',
  'pie',
  'aggregate',
  'funnel',
  'calculated',
] as const
export type ChartType = (typeof CHART_TYPES)[number]

/**
 * Fontes de dados disponíveis para o widget "view" (sempre layout tabela) —
 * as entidades CRM do Steel que já têm endpoint de listagem por workspace.
 * Adaptação: o original também inclui `form-submissions`/`page-views`
 * (eventos, não a entidade), que o Steel não expõe como recurso de lista
 * dedicado — fora do escopo desta fase.
 */
export const VIEW_SOURCES = [
  'companies',
  'people',
  'opportunities',
  'leads',
  'tasks',
  'notes',
  'forms',
  'whatsapp-conversations',
  'whatsapp-broadcasts',
  // Comunicação — flattened rows served by
  // `whatsapp/dashboards/sources/<source>` (answer, stage, attendant…).
  'whatsapp-ai-campaign-recipients',
  'whatsapp-attendances',
  'whatsapp-conversation-events',
  'whatsapp-sla-cycles',
  'whatsapp-team-members',
  'whatsapp-messages',
  'whatsapp-broadcast-recipients',
  'whatsapp-templates',
  'whatsapp-costs',
  'whatsapp-ai-campaign-actions',
  'whatsapp-calls',
  'whatsapp-charges',
  'whatsapp-appointments',
  'whatsapp-chatbot-sessions',
  'whatsapp-flow-responses',
  'whatsapp-ad-referrals',
  'whatsapp-ad-spends',
  'whatsapp-contacts',
  // ServiceDesk — linhas achatadas servidas por
  // `servicedesk/dashboards/sources/<fonte>` (campos derivados de SLA, MTTR…).
  'sd-tickets',
  'sd-ticket-costs',
  'sd-ticket-events',
  'sd-kb-articles',
  // CRM — flattened rows served by `crm/dashboards/sources/<source>`
  // (names resolved, derived booleans and day counts).
  'crm-proposals',
  'crm-contracts',
  'crm-charges',
  'crm-activities',
  'crm-quotas',
  'crm-health',
  'crm-campaigns',
  'crm-lead-stage-events',
] as const
export type ViewSource = (typeof VIEW_SOURCES)[number]

/** Fontes do chart: as do view + "socials" (séries das redes conectadas). */
export const CHART_SOURCES = [...VIEW_SOURCES, 'socials'] as const
export type ChartSource = (typeof CHART_SOURCES)[number]

/**
 * Métricas comparáveis entre redes/contas quando `source === "socials"`.
 * Sem OAuth real ainda (Fase 13 do plano), o backend de métricas sociais no
 * Steel não coleta esses dados — o widget fica funcional na UI, mas a série
 * vem vazia até essa integração existir.
 */
export const SOCIAL_METRICS = [
  'views',
  'followers',
  'impressions',
  'clicks',
  'conversions',
  'cost',
] as const
export type SocialMetric = (typeof SOCIAL_METRICS)[number]

export const FILTER_OPERATORS = [
  'contains',
  'equals',
  'not_equals',
  'is_empty',
  'is_not_empty',
] as const

const ViewFilterSchema = z.object({
  field: z.string().trim().min(1).max(100),
  operator: z.enum(FILTER_OPERATORS),
  value: z.string().trim().max(500).optional().default(''),
})

const ViewSortSchema = z.object({
  field: z.string().trim().min(1).max(100),
  direction: z.enum(['asc', 'desc']),
})

/** Modo de ordenação de um eixo (sem ordenação / crescente / decrescente). */
export const SORT_MODES = ['none', 'asc', 'desc'] as const
export type SortMode = (typeof SORT_MODES)[number]
const SortModeSchema = z.enum(SORT_MODES)

/**
 * Janela de comparação do widget "aggregate": total do período atual (N dias)
 * + variação % vs os N dias imediatamente anteriores. Só se aplica a
 * `chartType === "aggregate"`.
 */
export const COMPARE_RANGES = ['7d', '30d'] as const
export type CompareRange = (typeof COMPARE_RANGES)[number]
const CompareRangeSchema = z.enum(COMPARE_RANGES)

/**
 * Como o valor de cada categoria é calculado a partir das linhas. `auto`
 * (legado) soma o campo de valor quando ele é numérico, senão conta.
 * `avg` ignora linhas sem número (ex.: MTTR só dos resolvidos).
 */
export const AGGREGATIONS = [
  'auto',
  'count',
  'sum',
  'avg',
  'min',
  'max',
] as const
export type Aggregation = (typeof AGGREGATIONS)[number]

/** Agrupamento do eixo X quando o campo é uma data. */
export const DATE_BUCKETS = ['day', 'week', 'month'] as const
export type DateBucket = (typeof DATE_BUCKETS)[number]

/**
 * Janela de tempo aplicada às linhas antes de agregar (no fuso do
 * navegador): hoje, últimos N dias, mês ou ano corrente. O campo de data é
 * `periodField` (padrão `createdAt`).
 */
export const PERIODS = ['today', '7d', '30d', '90d', 'month', 'year'] as const
export type Period = (typeof PERIODS)[number]

/** Campos opcionais comuns a chart e view (ausentes = comportamento legado). */
const dataWindowShape = {
  /** Título exibido no cabeçalho do widget. */
  title: z.string().trim().max(120).optional(),
  period: z.enum(PERIODS).optional(),
  periodField: z.string().trim().max(100).optional(),
  /** Top N (categorias no chart, linhas na tabela). */
  limit: z.number().int().min(1).max(500).optional(),
}

/** Agregações de um operando (sem o `auto` legado). */
export const OPERAND_AGGREGATIONS = [
  'count',
  'sum',
  'avg',
  'min',
  'max',
] as const
export type OperandAggregation = (typeof OPERAND_AGGREGATIONS)[number]

/** Operando medido: agregação das linhas de uma fonte (filtros + período). */
const CalculatedMetricOperandSchema = z.strictObject({
  kind: z.literal('metric'),
  source: z.enum(VIEW_SOURCES),
  /** Campo agregado; ausente = contagem de registros. */
  field: z.string().trim().max(100).optional(),
  aggregation: z.enum(OPERAND_AGGREGATIONS).default('count'),
  filters: z.array(ViewFilterSchema).max(20).default([]),
  period: z.enum(PERIODS).optional(),
  /** Campo de data do período (e da tendência); padrão `createdAt`. */
  periodField: z.string().trim().max(100).optional(),
})

/** Operando fixo digitado à mão (ex.: investimento do mês). */
const CalculatedManualOperandSchema = z.strictObject({
  kind: z.literal('manual'),
  value: z.number().finite(),
})

export const CalculatedOperandSchema = z.discriminatedUnion('kind', [
  CalculatedMetricOperandSchema,
  CalculatedManualOperandSchema,
])
export type CalculatedOperand = z.infer<typeof CalculatedOperandSchema>
export type CalculatedMetricOperand = z.infer<
  typeof CalculatedMetricOperandSchema
>

/** "Indicador calculado": `a <operação> b`, exibido como número, % ou R$. */
export const CalculatedConfigSchema = z.strictObject({
  operation: z.enum(CALCULATED_OPERATIONS).default('divide'),
  a: CalculatedOperandSchema,
  b: CalculatedOperandSchema,
  format: z.enum(CALCULATED_FORMATS).default('number'),
  /** Com tendência, mostra o indicador por dia/semana/mês em linha. */
  trend: z.enum(DATE_BUCKETS).optional(),
})
export type CalculatedConfig = z.infer<typeof CalculatedConfigSchema>

/**
 * Customização completa do chart. Os campos relevantes variam por
 * `chartType`; campos não usados pelo tipo são ignorados no render.
 * Agregação do valor: soma quando o campo de valor é numérico, senão
 * contagem.
 */
export const ChartConfigSchema = z
  .object({
    chartType: z.enum(CHART_TYPES),

    // Dados
    source: z.enum(CHART_SOURCES).default('companies'),
    filters: z.array(ViewFilterSchema).max(20).default([]),
    /** Redes a incluir quando source = "socials" (multi-select). */
    platforms: z.array(z.enum(CRM_SOCIAL_PLATFORMS)).max(6).default([]),
    /** Só usado quando `chartType === "aggregate"`. */
    compareRange: CompareRangeSchema.optional(),
    /** Só usado (e obrigatório) quando `chartType === "calculated"`. */
    calculated: CalculatedConfigSchema.optional(),

    // Eixos / dados
    xField: z.string().trim().max(100).optional(),
    yField: z.string().trim().max(100).optional(),
    groupBy: z.string().trim().max(100).optional(),
    xSort: SortModeSchema.default('none'),
    ySort: SortModeSchema.default('none'),
    omitZero: z.boolean().default(false),
    cumulative: z.boolean().default(false),
    yMin: z.number().optional(),
    yMax: z.number().optional(),
    hideEmpty: z.boolean().default(false),

    // Estilo
    xAxisName: z.string().trim().max(100).default(''),
    yAxisName: z.string().trim().max(100).default(''),
    stacked: z.boolean().default(false),
    dataLabels: z.boolean().default(false),
    legend: z.boolean().default(true),
    prefix: z.string().trim().max(20).default(''),
    suffix: z.string().trim().max(20).default(''),

    // Extensões (opcionais — configs antigas continuam iguais)
    ...dataWindowShape,
    aggregation: z.enum(AGGREGATIONS).optional(),
    dateBucket: z.enum(DATE_BUCKETS).optional(),
    /** Casas decimais do número exibido (padrão: 0 na contagem, até 1 na média). */
    decimals: z.number().int().min(0).max(4).optional(),
    /**
     * Como o valor é exibido. Ausente: campos de tempo (minutos, horas, dias)
     * viram "45min", "1h 54min", "2d 3h" sozinhos. `duration` força duração
     * (lê o número como minutos); `number` força o número puro.
     */
    valueFormat: z.enum(['number', 'duration']).optional(),
    /** Cor de destaque do número do "aggregate" (ex.: vermelho p/ violados). */
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida')
      .optional(),
    /**
     * Limite (na unidade do campo, ex.: minutos) a partir do qual `color`
     * vale. Ausente: a cor vale sempre; no limite ou abaixo, o número volta à
     * cor normal.
     */
    colorAbove: z.number().optional(),
  })
  .refine((config) => config.chartType !== 'calculated' || config.calculated, {
    path: ['calculated'],
    message: 'Informe os dois operandos do indicador',
  })

export const ViewConfigSchema = z.object({
  source: z.enum(VIEW_SOURCES),
  fields: z.array(z.string().trim().min(1).max(100)).max(50).default([]),
  filters: z.array(ViewFilterSchema).max(20).default([]),
  sort: z.array(ViewSortSchema).max(10).default([]),
  ...dataWindowShape,
})

export const IframeConfigSchema = z.object({
  url: z.url('Informe uma URL válida').max(2000),
})

export const RichTextConfigSchema = z.object({
  html: z.string().max(50_000, 'Conteúdo muito longo').default(''),
})

/** Schema de config correspondente ao tipo do widget. */
export function widgetConfigSchema(type: WidgetType) {
  switch (type) {
    case 'CHART':
      return ChartConfigSchema
    case 'VIEW':
      return ViewConfigSchema
    case 'IFRAME':
      return IframeConfigSchema
    case 'RICH_TEXT':
      return RichTextConfigSchema
    case 'SALES':
      return SalesConfigSchema
  }
}

export type ChartConfig = z.infer<typeof ChartConfigSchema>
export type ViewConfig = z.infer<typeof ViewConfigSchema>
export type IframeConfig = z.infer<typeof IframeConfigSchema>
export type RichTextConfig = z.infer<typeof RichTextConfigSchema>

const layoutShape = {
  x: z.number().int().min(0).max(100).default(0),
  y: z.number().int().min(0).max(1000).default(0),
  w: z.number().int().min(1).max(12).default(4),
  h: z.number().int().min(1).max(60).default(6),
  /** Screen of the dashboard (0-based); absent = the first one. */
  page: z
    .number()
    .int()
    .min(0)
    .max(MAX_DASHBOARD_PAGES - 1)
    .optional(),
}

export const CreateCrmDashboardWidgetSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('CHART'),
    config: ChartConfigSchema,
    ...layoutShape,
  }),
  z.object({
    type: z.literal('VIEW'),
    config: ViewConfigSchema,
    ...layoutShape,
  }),
  z.object({
    type: z.literal('IFRAME'),
    config: IframeConfigSchema,
    ...layoutShape,
  }),
  z.object({
    type: z.literal('RICH_TEXT'),
    config: RichTextConfigSchema,
    ...layoutShape,
  }),
  z.object({
    type: z.literal('SALES'),
    config: SalesConfigSchema,
    ...layoutShape,
  }),
])

export type CreateCrmDashboardWidgetDTO = z.infer<
  typeof CreateCrmDashboardWidgetSchema
>

/** Atualização parcial. `config` é validado contra o tipo do widget no service. */
export const UpdateCrmDashboardWidgetSchema = z
  .object({
    x: layoutShape.x.unwrap(),
    y: layoutShape.y.unwrap(),
    w: layoutShape.w.unwrap(),
    h: layoutShape.h.unwrap(),
    page: layoutShape.page.unwrap(),
    config: z.unknown(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo para atualizar',
  })

export type UpdateCrmDashboardWidgetDTO = z.infer<
  typeof UpdateCrmDashboardWidgetSchema
>

/** Atualização em lote das posições/tamanhos (drag/resize do grid). */
export const CrmDashboardWidgetLayoutBatchSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        x: layoutShape.x.unwrap(),
        y: layoutShape.y.unwrap(),
        w: layoutShape.w.unwrap(),
        h: layoutShape.h.unwrap(),
        page: layoutShape.page.unwrap().optional(),
      }),
    )
    .max(200),
})

export type CrmDashboardWidgetLayoutBatchDTO = z.infer<
  typeof CrmDashboardWidgetLayoutBatchSchema
>

/* -------------------------------- templates -------------------------------- */

/** Ready-made dashboards a workspace can start from in one click. */
export const DASHBOARD_TEMPLATES = ['sales'] as const
export type DashboardTemplate = (typeof DASHBOARD_TEMPLATES)[number]

export const CreateCrmDashboardFromTemplateSchema = z.object({
  template: z.enum(DASHBOARD_TEMPLATES),
  title: z.string().trim().min(1).max(200).optional(),
})

export type CreateCrmDashboardFromTemplateDTO = z.infer<
  typeof CreateCrmDashboardFromTemplateSchema
>
