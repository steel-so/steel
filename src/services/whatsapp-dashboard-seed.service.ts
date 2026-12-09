import type { Prisma } from '@prisma/client'
import type z from 'zod'
import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import { ok, type Result } from '@/src/lib/result'
import {
  CrmDashboardRepository,
  CrmDashboardWidgetRepository,
} from '@/src/repositories/crm-dashboard.repository'
import { CrmReportRepository } from '@/src/repositories/crm-report.repository'
import {
  ChartConfigSchema,
  type CreateCrmDashboardWidgetDTO,
  ViewConfigSchema,
} from '@/src/schemas/crm-dashboard.schema'
import type { CreateCrmReportDTO } from '@/src/schemas/crm-report.schema'

/**
 * Dashboards e relatórios padrão do módulo COMMUNICATION (zap) — cobrem o
 * caso de workspaces que não querem montar seus próprios dashboards do zero.
 * Idempotente por título/nome: seguro pra rodar de novo (toggle do módulo,
 * backfill de workspaces já habilitados).
 */

const ATENDIMENTO_TITLE = 'Atendimento'
const CAMPANHAS_TITLE = 'Campanhas'
const TEMPOS_TITLE = 'Tempos de atendimento'
const CONVERSAS_REPORT_NAME = 'Conversas do WhatsApp'
const TRANSMISSOES_REPORT_NAME = 'Transmissões do WhatsApp'
const OPEN_CONVERSATIONS_TITLE = 'Conversas em aberto'
const LEGACY_UNREAD_TITLE = 'Conversas com mensagens não lidas'
const LONGEST_WAIT_TITLE = 'Maior espera agora'
const LONGEST_WAIT_ALERT_MINUTES = 15

type Layout = { x: number; y: number; w: number; h: number }

function chartWidget(
  config: z.input<typeof ChartConfigSchema>,
  layout: Layout,
): CreateCrmDashboardWidgetDTO {
  return { type: 'CHART', config: ChartConfigSchema.parse(config), ...layout }
}

function viewWidget(
  config: z.input<typeof ViewConfigSchema>,
  layout: Layout,
): CreateCrmDashboardWidgetDTO {
  return { type: 'VIEW', config: ViewConfigSchema.parse(config), ...layout }
}

const ATENDIMENTO_WIDGETS: CreateCrmDashboardWidgetDTO[] = [
  chartWidget(
    {
      chartType: 'aggregate',
      source: 'whatsapp-conversations',
      title: 'Conversas abertas',
      filters: [{ field: 'status', operator: 'not_equals', value: 'CLOSED' }],
      xAxisName: 'Conversas abertas',
    },
    { x: 0, y: 0, w: 3, h: 4 },
  ),
  chartWidget(
    {
      chartType: 'aggregate',
      source: 'whatsapp-conversations',
      title: 'Conversas com IA ativa',
      filters: [{ field: 'aiActive', operator: 'equals', value: 'true' }],
      xAxisName: 'Conversas com IA ativa',
    },
    { x: 3, y: 0, w: 3, h: 4 },
  ),
  chartWidget(
    {
      chartType: 'aggregate',
      source: 'whatsapp-conversations',
      title: 'Transferidas para humano (7 dias)',
      filters: [{ field: 'aiHandoff', operator: 'equals', value: 'true' }],
      compareRange: '7d',
      xAxisName: 'Transferidas para humano (7 dias)',
    },
    { x: 6, y: 0, w: 3, h: 4 },
  ),
  chartWidget(
    {
      chartType: 'aggregate',
      source: 'whatsapp-conversations',
      title: 'Conversas nos últimos 30 dias',
      compareRange: '30d',
      xAxisName: 'Conversas nos últimos 30 dias',
    },
    { x: 9, y: 0, w: 3, h: 4 },
  ),
  chartWidget(
    {
      chartType: 'pie',
      source: 'whatsapp-conversations',
      title: 'Conversas por status',
      xField: 'status',
      xAxisName: 'Status',
    },
    { x: 0, y: 4, w: 4, h: 6 },
  ),
  chartWidget(
    {
      chartType: 'horizontal',
      source: 'whatsapp-conversations',
      title: 'Conversas por atendente',
      xField: 'assignedUserId',
      xAxisName: 'Atendente',
      yAxisName: 'Conversas',
    },
    { x: 4, y: 4, w: 4, h: 6 },
  ),
  chartWidget(
    {
      chartType: 'line',
      source: 'whatsapp-conversations',
      title: 'Novas conversas por dia',
      xField: 'createdAt',
      xAxisName: 'Dia',
      yAxisName: 'Novas conversas',
    },
    { x: 8, y: 4, w: 4, h: 6 },
  ),
  viewWidget(
    {
      source: 'whatsapp-conversations',
      title: OPEN_CONVERSATIONS_TITLE,
      fields: [
        'contactName',
        'contactWaId',
        'assignedUserId',
        'unreadCount',
        'status',
        'lastMessageAt',
      ],
      filters: [{ field: 'status', operator: 'not_equals', value: 'CLOSED' }],
      sort: [{ field: 'lastMessageAt', direction: 'desc' }],
    },
    { x: 0, y: 10, w: 12, h: 6 },
  ),
]

const CAMPANHAS_WIDGETS: CreateCrmDashboardWidgetDTO[] = [
  chartWidget(
    {
      chartType: 'aggregate',
      source: 'whatsapp-broadcasts',
      title: 'Transmissões em execução',
      filters: [{ field: 'status', operator: 'equals', value: 'RUNNING' }],
      xAxisName: 'Transmissões em execução',
    },
    { x: 0, y: 0, w: 4, h: 4 },
  ),
  chartWidget(
    {
      chartType: 'aggregate',
      source: 'whatsapp-broadcasts',
      title: 'Mensagens enviadas (30 dias)',
      yField: 'sentCount',
      compareRange: '30d',
      xAxisName: 'Mensagens enviadas (30 dias)',
    },
    { x: 4, y: 0, w: 4, h: 4 },
  ),
  chartWidget(
    {
      chartType: 'aggregate',
      source: 'whatsapp-broadcasts',
      title: 'Falhas de envio (30 dias)',
      yField: 'failedCount',
      compareRange: '30d',
      xAxisName: 'Falhas de envio (30 dias)',
    },
    { x: 8, y: 0, w: 4, h: 4 },
  ),
  chartWidget(
    {
      chartType: 'pie',
      source: 'whatsapp-broadcasts',
      title: 'Transmissões por status',
      xField: 'status',
      xAxisName: 'Status',
    },
    { x: 0, y: 4, w: 4, h: 6 },
  ),
  chartWidget(
    {
      chartType: 'vertical',
      source: 'whatsapp-broadcasts',
      title: 'Enviados por transmissão',
      xField: 'name',
      yField: 'sentCount',
      xAxisName: 'Campanha',
      yAxisName: 'Enviados',
    },
    { x: 4, y: 4, w: 8, h: 6 },
  ),
  chartWidget(
    {
      chartType: 'line',
      source: 'whatsapp-broadcasts',
      title: 'Transmissões por data agendada',
      xField: 'scheduledAt',
      xAxisName: 'Data agendada',
      yAxisName: 'Transmissões',
    },
    { x: 0, y: 10, w: 12, h: 5 },
  ),
  viewWidget(
    {
      source: 'whatsapp-broadcasts',
      title: 'Lista de transmissões',
      fields: [
        'name',
        'status',
        'recipientCount',
        'sentCount',
        'failedCount',
        'scheduledAt',
      ],
      sort: [{ field: 'createdAt', direction: 'desc' }],
    },
    { x: 0, y: 15, w: 12, h: 6 },
  ),
]

const OPEN_FILTER = [
  { field: 'isOpen', operator: 'equals', value: 'true' },
] as const

const TEMPOS_WIDGETS: CreateCrmDashboardWidgetDTO[] = [
  chartWidget(
    {
      chartType: 'aggregate',
      source: 'whatsapp-attendances',
      title: 'Tempo médio de resposta',
      yField: 'avgResponseMinutes',
      aggregation: 'avg',
      valueFormat: 'duration',
      xAxisName: 'Tempo médio de resposta',
    },
    { x: 0, y: 0, w: 3, h: 4 },
  ),
  chartWidget(
    {
      chartType: 'aggregate',
      source: 'whatsapp-attendances',
      title: 'Tempo médio das conversas abertas',
      yField: 'openMinutes',
      aggregation: 'avg',
      filters: [...OPEN_FILTER],
      valueFormat: 'duration',
      xAxisName: 'Tempo médio das conversas abertas',
    },
    { x: 3, y: 0, w: 3, h: 4 },
  ),
  chartWidget(
    {
      chartType: 'aggregate',
      source: 'whatsapp-attendances',
      title: LONGEST_WAIT_TITLE,
      yField: 'waitingMinutes',
      aggregation: 'max',
      valueFormat: 'duration',
      color: '#dc2626',
      colorAbove: LONGEST_WAIT_ALERT_MINUTES,
      xAxisName: LONGEST_WAIT_TITLE,
    },
    { x: 6, y: 0, w: 3, h: 4 },
  ),
  chartWidget(
    {
      chartType: 'aggregate',
      source: 'whatsapp-attendances',
      title: 'Duração média das encerradas',
      yField: 'durationMinutes',
      aggregation: 'avg',
      valueFormat: 'duration',
      xAxisName: 'Duração média das encerradas',
    },
    { x: 9, y: 0, w: 3, h: 4 },
  ),
  chartWidget(
    {
      chartType: 'horizontal',
      source: 'whatsapp-attendances',
      title: 'Tempo médio de resposta por atendente',
      xField: 'attendant',
      yField: 'avgResponseMinutes',
      aggregation: 'avg',
      xAxisName: 'Atendente',
      valueFormat: 'duration',
      yAxisName: 'Tempo médio de resposta',
    },
    { x: 0, y: 4, w: 6, h: 6 },
  ),
  chartWidget(
    {
      chartType: 'horizontal',
      source: 'whatsapp-attendances',
      title: 'Tempo médio das abertas por atendente',
      xField: 'attendant',
      yField: 'openMinutes',
      aggregation: 'avg',
      filters: [...OPEN_FILTER],
      xAxisName: 'Atendente',
      valueFormat: 'duration',
      yAxisName: 'Tempo médio das abertas',
    },
    { x: 6, y: 4, w: 6, h: 6 },
  ),
  chartWidget(
    {
      chartType: 'line',
      source: 'whatsapp-attendances',
      title: 'Tempo médio de resposta por dia',
      xField: 'createdAt',
      yField: 'avgResponseMinutes',
      aggregation: 'avg',
      dateBucket: 'day',
      xAxisName: 'Dia',
      valueFormat: 'duration',
      yAxisName: 'Tempo médio de resposta',
    },
    { x: 0, y: 10, w: 12, h: 5 },
  ),
  viewWidget(
    {
      source: 'whatsapp-attendances',
      title: 'Quem está esperando uma pessoa agora',
      fields: [
        'contactName',
        'contactPhone',
        'attendant',
        'team',
        'waitingMinutes',
        'openMinutes',
        'lastInboundAt',
      ],
      filters: [{ field: 'isWaiting', operator: 'equals', value: 'true' }],
      sort: [{ field: 'waitingMinutes', direction: 'desc' }],
      limit: 50,
    },
    { x: 0, y: 15, w: 12, h: 6 },
  ),
]

const CONVERSAS_REPORT: Omit<CreateCrmReportDTO, 'name'> = {
  source: 'whatsapp_conversation',
  columns: [
    'contactName',
    'contactWaId',
    'contactAt',
    'status',
    'assignedUserName',
    'teamName',
    'aiActive',
    'aiHandoff',
    'unreadCount',
    'avgSentimentScore',
    'lastMessageAt',
    'createdAt',
  ],
  filters: [],
  sort: { field: 'lastMessageAt', direction: 'desc' },
}

const TRANSMISSOES_REPORT: Omit<CreateCrmReportDTO, 'name'> = {
  source: 'whatsapp_broadcast',
  columns: [
    'name',
    'status',
    'recipientCount',
    'sentCount',
    'failedCount',
    'scheduledAt',
    'createdAt',
  ],
  filters: [],
  sort: { field: 'createdAt', direction: 'desc' },
}

type StoredConfig = Record<string, unknown>

function isRecord(value: unknown): value is StoredConfig {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isLegacyUnreadFilter(filters: unknown): boolean {
  if (!Array.isArray(filters) || filters.length !== 1) return false
  const [filter] = filters
  return (
    isRecord(filter) &&
    filter.field === 'unreadCount' &&
    filter.operator === 'not_equals' &&
    filter.value === '0'
  )
}

/** Config corrigida de um widget semeado numa versão antiga, ou `null` se já está certa. */
export function patchedWidgetConfig(config: unknown): StoredConfig | null {
  if (!isRecord(config)) return null
  const label = config.title ?? config.xAxisName
  if (
    label === LONGEST_WAIT_TITLE &&
    config.chartType === 'aggregate' &&
    config.colorAbove === undefined
  ) {
    return { ...config, colorAbove: LONGEST_WAIT_ALERT_MINUTES }
  }
  if (
    config.source === 'whatsapp-conversations' &&
    config.title !== undefined &&
    config.title !== LEGACY_UNREAD_TITLE
  ) {
    return null
  }
  if (
    config.source === 'whatsapp-conversations' &&
    isLegacyUnreadFilter(config.filters)
  ) {
    return {
      ...config,
      title: OPEN_CONVERSATIONS_TITLE,
      filters: [{ field: 'status', operator: 'not_equals', value: 'CLOSED' }],
    }
  }
  return null
}

/** Widgets de dashboards semeados antes das correções: idempotente, só mexe no que ainda está antigo. */
async function patchSeededWidgets(dashboardId: string): Promise<Result<void>> {
  const widgets =
    await CrmDashboardWidgetRepository.listByDashboard(dashboardId)
  if (!widgets.ok) return widgets
  for (const widget of widgets.value) {
    const config = patchedWidgetConfig(widget.config)
    if (!config) continue
    const updated = await CrmDashboardWidgetRepository.update(widget.id, {
      config: config as Prisma.InputJsonValue,
    })
    if (!updated.ok) return updated
  }
  return ok(undefined)
}

async function createDashboardIfMissing(
  workspaceId: string,
  actorId: string,
  title: string,
  widgets: CreateCrmDashboardWidgetDTO[],
): Promise<Result<void>> {
  const existing = await CrmDashboardRepository.listByWorkspace(
    workspaceId,
    'COMMUNICATION',
  )
  if (!existing.ok) return existing
  const current = existing.value.find((dashboard) => dashboard.title === title)
  if (current) return patchSeededWidgets(current.id)

  const dashboard = await CrmDashboardRepository.create({
    workspaceId,
    createdById: actorId,
    title,
    module: 'COMMUNICATION',
  })
  if (!dashboard.ok) return dashboard

  for (const widget of widgets) {
    const created = await CrmDashboardWidgetRepository.create({
      dashboardId: dashboard.value.id,
      type: widget.type,
      x: widget.x,
      y: widget.y,
      w: widget.w,
      h: widget.h,
      config: widget.config as Prisma.InputJsonValue,
    })
    if (!created.ok) {
      logger.error('whatsapp_dashboard_seed.widget_failed', {
        workspaceId,
        dashboardTitle: title,
        error: created.error,
      })
    }
  }

  auditMutation({
    entity: 'crm_dashboard',
    action: 'create',
    actorId,
    targetId: dashboard.value.id,
    meta: { seeded: true, module: 'COMMUNICATION', title },
  })

  return ok(undefined)
}

/**
 * Reports seeded before the agent's name was a column list the raw user id
 * (`assignedUserId`): swap it for the name (dropping the id when the name is
 * already there), once.
 */
async function showAgentName(report: {
  id: string
  columns: Prisma.JsonValue
}): Promise<Result<void>> {
  if (!Array.isArray(report.columns)) return ok(undefined)
  if (!report.columns.includes('assignedUserId')) return ok(undefined)
  const columns = [
    ...new Set(
      report.columns.map((column) =>
        column === 'assignedUserId' ? 'assignedUserName' : column,
      ),
    ),
  ]
  const updated = await CrmReportRepository.update(report.id, {
    columns: columns as Prisma.InputJsonValue,
  })
  if (!updated.ok) return updated
  return ok(undefined)
}

async function createReportIfMissing(
  workspaceId: string,
  actorId: string,
  name: string,
  spec: Omit<CreateCrmReportDTO, 'name'>,
): Promise<Result<void>> {
  const existing = await CrmReportRepository.listByWorkspace(
    workspaceId,
    'COMMUNICATION',
  )
  if (!existing.ok) return existing
  const current = existing.value.find((report) => report.name === name)
  if (current) return showAgentName(current)

  const report = await CrmReportRepository.create({
    workspaceId,
    createdById: actorId,
    module: 'COMMUNICATION',
    name,
    source: spec.source,
    columns: spec.columns as Prisma.InputJsonValue,
    filters: spec.filters as Prisma.InputJsonValue,
    groupBy: spec.groupBy,
    sort: spec.sort as Prisma.InputJsonValue | undefined,
  })
  if (!report.ok) return report

  auditMutation({
    entity: 'crm_report',
    action: 'create',
    actorId,
    targetId: report.value.id,
    meta: { seeded: true, module: 'COMMUNICATION', name },
  })

  return ok(undefined)
}

export const WhatsAppDashboardSeedService = {
  /**
   * Cria os dashboards "Atendimento"/"Campanhas"/"Tempos de atendimento" e os relatórios de
   * conversas/transmissões, pulando o que já existir (por título/nome).
   */
  async seedDefaults(
    workspaceId: string,
    actorId: string,
  ): Promise<Result<void>> {
    const dashboard1 = await createDashboardIfMissing(
      workspaceId,
      actorId,
      ATENDIMENTO_TITLE,
      ATENDIMENTO_WIDGETS,
    )
    if (!dashboard1.ok) return dashboard1

    const dashboard2 = await createDashboardIfMissing(
      workspaceId,
      actorId,
      CAMPANHAS_TITLE,
      CAMPANHAS_WIDGETS,
    )
    if (!dashboard2.ok) return dashboard2

    const dashboard3 = await createDashboardIfMissing(
      workspaceId,
      actorId,
      TEMPOS_TITLE,
      TEMPOS_WIDGETS,
    )
    if (!dashboard3.ok) return dashboard3

    const report1 = await createReportIfMissing(
      workspaceId,
      actorId,
      CONVERSAS_REPORT_NAME,
      CONVERSAS_REPORT,
    )
    if (!report1.ok) return report1

    const report2 = await createReportIfMissing(
      workspaceId,
      actorId,
      TRANSMISSOES_REPORT_NAME,
      TRANSMISSOES_REPORT,
    )
    if (!report2.ok) return report2

    return ok(undefined)
  },
}
