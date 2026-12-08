import type { RouteConfig } from '../../registry'
import {
  SalesPerformanceDTO,
  SalesReportQuery,
} from '../../schemas/crm/reports-sales'
import { CRM_ERRORS, crmAccess, describe } from './shared'

/** CRM · Relatórios — `reports/sales-performance`. */
export const crmSalesReportRoutes: RouteConfig[] = [
  {
    method: 'get',
    path: '/workspaces/{id}/crm/reports/sales-performance',
    tags: ['CRM · Relatórios e dashboards'],
    summary: 'Relatório de desempenho comercial',
    description: describe(
      [
        'Tempos de resposta (lead e usuário), captação até contato, proposta e fechamento, ciclo de venda, conversão por etapa do funil, ticket médio, receita total, MRR/ARR e cumprimento de metas, mais as tabelas por vendedor e por equipe e as séries mensais. Cada KPI traz a definição em `hint`.',
        '',
        'Todos os filtros valem para todas as métricas. OWNER/ADMIN veem todos; um MEMBER vê só a própria linha, a menos que um gestor ligue `reportsMemberVisibility: ALL` nas configurações do CRM.',
      ].join('\n'),
      crmAccess('reports', 'VIEW'),
    ),
    query: SalesReportQuery,
    responses: {
      200: { description: 'Relatório.', schema: SalesPerformanceDTO },
    },
    errors: [
      ...CRM_ERRORS,
      {
        code: 'VALIDATION_ERROR',
        when: 'Período inválido (início depois do fim ou maior que 800 dias) ou filtro mal formado',
      },
    ],
  },
]
