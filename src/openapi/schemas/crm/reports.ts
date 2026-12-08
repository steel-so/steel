import { z } from 'zod'
import { CrmDashboardSettingsSchema } from '@/src/schemas/crm-dashboard.schema'
import {
  CRM_REPORT_FILTER_OPERATORS,
  CRM_REPORT_SOURCES,
  CrmReportDataSchema,
  CrmReportQuerySchema,
} from '@/src/schemas/crm-report.schema'
import { SalesMetricSchema } from '@/src/schemas/crm-sales-metrics.schema'
import { dto } from '../../common'

/** DTOs de relatórios e dashboards do CRM (`types/crm-report.d.ts`, `types/crm-dashboard.d.ts`). */

const dateTime = () => z.iso.datetime()
const MODULES = ['SERVICE_DESK', 'CRM', 'COMMUNICATION'] as const

export const CrmReportDTO = dto(
  'CrmReport',
  z.object({
    id: z.string().meta({ example: 'ckw1rprt0000ab7d3k1e5xyz' }),
    workspaceId: z.string(),
    module: z.enum(MODULES).meta({
      description: 'Módulo dono do relatório (as rotas do CRM criam `CRM`).',
    }),
    name: z.string().meta({ example: 'Oportunidades por etapa' }),
    source: z.enum(CRM_REPORT_SOURCES).meta({
      description: 'Fonte legada (fonte do primeiro dataset).',
    }),
    columns: z.array(z.string()),
    filters: z.array(
      z.object({
        field: z.string(),
        operator: z.enum(CRM_REPORT_FILTER_OPERATORS),
        value: z.string(),
      }),
    ),
    groupBy: z.string().nullable(),
    sort: z
      .object({ field: z.string(), direction: z.enum(['asc', 'desc']) })
      .nullable(),
    query: CrmReportQuerySchema.meta({
      description:
        'Query normalizada (join/union). Sempre presente — sintetizada a partir dos campos legados quando não foi salva.',
    }),
    position: z.number(),
    createdById: z.string(),
    updatedById: z.string().nullable(),
    createdAt: dateTime(),
    updatedAt: dateTime(),
  }),
)

export const CrmReportDataDTO = dto(
  'CrmReportData',
  CrmReportDataSchema.meta({
    description:
      'Resultado processado: `columns` (chave + rótulo) e `rows` indexadas por `column.key`; `total` = número de linhas.',
  }),
)

export const CrmDashboardDTO = dto(
  'CrmDashboard',
  z.object({
    id: z.string().meta({ example: 'ckw1dash0000ab7d3k1e5xyz' }),
    title: z.string().meta({ example: 'Vendas do trimestre' }),
    workspaceId: z.string(),
    module: z.enum(MODULES),
    createdById: z.string(),
    updatedById: z.string().nullable(),
    position: z.number(),
    settings: CrmDashboardSettingsSchema.meta({
      description:
        'Telas do painel (`pages`, 1 a 3 títulos) e rotação do modo TV (`rotateSeconds`, 0 = sem rotação).',
    }),
    createdAt: dateTime(),
    updatedAt: dateTime(),
  }),
)

export const CrmDashboardWidgetDTO = dto(
  'CrmDashboardWidget',
  z.object({
    id: z.string(),
    dashboardId: z.string(),
    type: z.enum(['CHART', 'VIEW', 'IFRAME', 'RICH_TEXT', 'SALES']),
    x: z.number().int(),
    y: z.number().int(),
    w: z.number().int().meta({ description: 'Largura em colunas (1–12).' }),
    h: z.number().int(),
    page: z.number().int().meta({ description: 'Tela do painel (0 a 2).' }),
    config: z.record(z.string(), z.unknown()).meta({
      description:
        'Configuração do tipo (`CHART`: gráfico; `VIEW`: tabela de uma fonte; `IFRAME`: `url`; `RICH_TEXT`: `html`; `SALES`: widget do kit de Vendas) — mesmo formato do corpo de criação.',
    }),
    createdAt: dateTime(),
    updatedAt: dateTime(),
  }),
)

const Person = z.object({
  id: z.string(),
  name: z.string(),
  image: z.string().nullable(),
})

export const CrmDashboardSourceRowDTO = dto(
  'CrmDashboardSourceRow',
  z.record(z.string(), z.unknown()).meta({
    description:
      'Linha achatada da fonte, com rótulos em pt-BR e campos derivados (`types/crm-dashboard-source.d.ts`). `crm-proposals`: status, valor, responsável, `isAccepted`, `acceptedPct` (0/100 — a média é a taxa de aceite), `viewCount`, `daysToAccept`. `crm-contracts`: valor, `daysToEnd`, `isExpiringSoon`, `renewedPct`. `crm-charges`: Pix/boleto, `isPaid`, `paidPct`, `daysToPay`. `crm-activities`: ação, entidade, usuário. `crm-quotas`: meta, atingido (negócios ganhos por `wonAt`), `attainmentPct`. `crm-health`: clientes e oportunidades com `riskScore`, `healthScore`, `level`. `crm-campaigns`: envio, entrega, abertura, cliques e conversão por campanha.',
    example: {
      id: 'ckp1',
      name: 'Proposta Acme',
      status: 'Aceita',
      responsible: 'Ana',
      amount: 1500,
      isAccepted: true,
      acceptedPct: 100,
      daysToAccept: 4,
    },
  }),
)

export const CrmDashboardLookupsDTO = dto(
  'CrmDashboardLookups',
  z.object({
    pipelines: z.array(z.object({ id: z.string(), name: z.string() })),
    stages: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        pipelineId: z.string(),
        category: z.enum(['OPEN', 'WON', 'LOST']),
        color: z.string().nullable(),
      }),
    ),
    users: z.array(Person),
  }),
)

export const CrmDashboardTvLinkDTO = dto(
  'CrmDashboardTvLink',
  z.object({
    id: z.string(),
    dashboardId: z.string(),
    name: z.string().meta({ example: 'TV da sala de vendas' }),
    path: z.string().meta({
      description: 'Caminho da tela, `/tv/<token>`.',
      example: '/tv/9Qm2xL7aP0bC4dE6fG8hJ1kL3mN5pQ7r',
    }),
    createdById: z.string(),
    lastUsedAt: dateTime().nullable(),
    revokedAt: dateTime().nullable(),
    createdAt: dateTime(),
  }),
)

export const CrmSalesMetricDTO = dto(
  'CrmSalesMetric',
  SalesMetricSchema.meta({
    description:
      'Métrica do kit de Vendas; o formato depende de `kind` (meta, ranking, pipeline, previsão, conversão, ticket/ciclo, parados, propostas, placar do dia, vitórias, indicadores e séries de relatório).',
  }),
)

export const CrmDashboardTvBootDTO = dto(
  'CrmDashboardTvBoot',
  z.object({
    module: z.enum(['CRM', 'COMMUNICATION']).meta({
      description: 'Módulo do painel por trás do link.',
    }),
    workspaceName: z.string(),
    timeZone: z.string().meta({ example: 'America/Sao_Paulo' }),
    dashboard: z.object({
      id: z.string(),
      title: z.string(),
      settings: CrmDashboardSettingsSchema,
    }),
    widgets: z.array(CrmDashboardWidgetDTO),
    lookups: CrmDashboardLookupsDTO,
  }),
)

export const CrmDashboardTvWidgetDataDTO = dto(
  'CrmDashboardTvWidgetData',
  z.object({
    type: z.enum(['SALES', 'ROWS']),
    metric: CrmSalesMetricDTO.optional(),
    rows: z.array(z.record(z.string(), z.unknown())).optional().meta({
      description:
        'Linhas da fonte do gráfico/tabela, sem dados de contato (e-mail, telefone, endereço, documentos e campos personalizados).',
    }),
  }),
)

const optionDto = z.object({ id: z.string(), name: z.string() })

export const CrmReportEntryDTO = dto(
  'CrmReportEntry',
  z.object({
    id: z.string(),
    reportKey: z.string().meta({
      description:
        'Id do relatório no registro do código (`campaigns`, `sales-performance`).',
      example: 'campaigns',
    }),
    name: z.string().meta({ example: 'Campanhas' }),
    description: z.string(),
    isDefault: z.boolean(),
    isSystem: z.boolean().meta({
      description:
        'Criada pela plataforma: não pode ser excluída, só duplicada.',
    }),
    filters: z.record(z.string(), z.string()),
    createdAt: dateTime(),
  }),
)

export const CrmReportFilterOptionsDTO = dto(
  'CrmReportFilterOptions',
  z.object({
    campaigns: z.array(optionDto),
    users: z.array(optionDto),
    teams: z.array(optionDto),
    products: z.array(optionDto),
    segments: z.array(z.string()),
    origins: z.array(z.string()),
    stages: z.array(z.object({ value: z.string(), label: z.string() })),
  }),
)

export const CrmReportSavedViewDTO = dto(
  'CrmReportSavedView',
  z.object({
    reportKey: z.string(),
    filters: z.record(z.string(), z.string()),
    updatedAt: dateTime(),
  }),
)

export const CrmStandardReportResultDTO = dto(
  'CrmStandardReportResult',
  z.object({
    id: z.string(),
    title: z.string(),
    generatedAt: dateTime(),
    filters: z.record(z.string(), z.unknown()),
    kpis: z.array(
      z.object({
        key: z.string(),
        label: z.string(),
        value: z.number().nullable(),
        format: z.enum([
          'text',
          'int',
          'percent',
          'currency',
          'duration',
          'date',
        ]),
        hint: z.string().optional(),
      }),
    ),
    columns: z.array(
      z.object({ key: z.string(), label: z.string(), format: z.string() }),
    ),
    rows: z.array(z.record(z.string(), z.unknown())),
    series: z
      .array(
        z.object({
          key: z.string(),
          label: z.string(),
          format: z.string(),
          points: z.array(z.object({ label: z.string(), value: z.number() })),
        }),
      )
      .optional(),
  }),
)
