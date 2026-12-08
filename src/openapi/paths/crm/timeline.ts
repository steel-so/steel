import { z } from 'zod'
import {
  TIMELINE_CATEGORIES,
  TIMELINE_MAX_LIMIT,
} from '@/src/lib/crm-timeline/types'
import type { RouteConfig } from '../../registry'
import { CrmTimelinePageDTO } from '../../schemas/crm/timeline'
import { CRM_ERRORS, crmAccess, describe, notFoundError } from './shared'

/**
 * CRM · Histórico do registro: a linha do tempo de lead, pessoa, empresa,
 * oportunidade e cliente. Todas as rotas usam a mesma query e a mesma
 * resposta; só muda a entidade e a permissão de leitura dela.
 */

const TimelineQuery = z.object({
  categories: z
    .string()
    .optional()
    .meta({
      description: `Categorias separadas por vírgula: ${TIMELINE_CATEGORIES.join(', ')}.`,
    }),
  from: z.string().optional().meta({
    description:
      'Início do período (`AAAA-MM-DD` ou data e hora ISO). Sem hora, vale o dia inteiro no fuso de São Paulo.',
  }),
  to: z.string().optional().meta({
    description:
      'Fim do período (`AAAA-MM-DD` ou data e hora ISO). Sem hora, vale até o fim do dia no fuso de São Paulo.',
  }),
  actor: z.string().trim().max(64).optional().meta({
    description:
      'ID de um usuário ou `automation`, `system`, `ai`, `api`, `import`, `webhook`.',
  }),
  cursor: z.string().max(300).optional().meta({
    description: 'Cursor opaco devolvido em `nextCursor`.',
  }),
  limit: z.coerce.number().int().min(1).max(TIMELINE_MAX_LIMIT).optional(),
  format: z.enum(['json', 'csv']).default('json').meta({
    description:
      '`csv` baixa o histórico filtrado (até 5.000 linhas) como anexo.',
  }),
})

const CustomerTimelineQuery = TimelineQuery.extend({
  kind: z.enum(['COMPANY', 'PERSON']).optional().meta({
    description:
      'O cliente é uma empresa (padrão) ou uma pessoa: o cliente não tem tabela própria.',
  }),
})

const RESPONSES = {
  200: {
    description:
      'Uma página do histórico, do mais novo para o mais antigo. Com `format=csv`, o arquivo `text/csv`.',
    schema: CrmTimelinePageDTO,
  },
} satisfies RouteConfig['responses']

function timelineRoute(config: {
  path: string
  tag: RouteConfig['tags'][0]
  entity: string
  idParam: string
  idDescription: string
  resource: 'leads' | 'people' | 'companies' | 'opportunities'
  customer?: boolean
}): RouteConfig {
  return {
    method: 'get',
    path: config.path,
    tags: [config.tag],
    summary: `Histórico ${config.entity}`,
    description: describe(
      'Junta as tabelas de origem (e-mails, conversas, propostas, movimentações) com os fatos que nenhuma tabela guarda (alterações cadastrais com antes e depois, saídas de lista, descadastros, automações revertidas). Ordem do mais novo para o mais antigo, paginado por cursor.',
      crmAccess(config.resource, 'VIEW'),
    ),
    params: { [config.idParam]: config.idDescription },
    query: config.customer ? CustomerTimelineQuery : TimelineQuery,
    responses: RESPONSES,
    errors: [...CRM_ERRORS, notFoundError('Registro')],
  }
}

export const crmTimelineRoutes: RouteConfig[] = [
  timelineRoute({
    path: '/workspaces/{id}/crm/leads/{leadId}/timeline',
    tag: 'CRM · Leads',
    entity: 'do lead',
    idParam: 'leadId',
    idDescription: 'ID do lead.',
    resource: 'leads',
  }),
  timelineRoute({
    path: '/workspaces/{id}/crm/people/{personId}/timeline',
    tag: 'CRM · Pessoas e empresas',
    entity: 'da pessoa',
    idParam: 'personId',
    idDescription: 'ID da pessoa.',
    resource: 'people',
  }),
  timelineRoute({
    path: '/workspaces/{id}/crm/companies/{companyId}/timeline',
    tag: 'CRM · Pessoas e empresas',
    entity: 'da empresa',
    idParam: 'companyId',
    idDescription: 'ID da empresa.',
    resource: 'companies',
  }),
  timelineRoute({
    path: '/workspaces/{id}/crm/opportunities/{opportunityId}/timeline',
    tag: 'CRM · Oportunidades',
    entity: 'da oportunidade',
    idParam: 'opportunityId',
    idDescription: 'ID da oportunidade.',
    resource: 'opportunities',
  }),
  timelineRoute({
    path: '/workspaces/{id}/crm/customers/{customerId}/timeline',
    tag: 'CRM · Clientes',
    entity: 'do cliente',
    idParam: 'customerId',
    idDescription: 'ID da empresa ou da pessoa que é cliente (veja `kind`).',
    resource: 'companies',
    customer: true,
  }),
]
