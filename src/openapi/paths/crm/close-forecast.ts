import {
  CrmCloseDatePolicySchema,
  CrmOpportunityCloseForecastSchema,
  UpdateCrmCloseDatePolicySchema,
} from '@/src/schemas/crm-close-date-policy.schema'
import { dto } from '../../common'
import type { RouteConfig } from '../../registry'
import {
  CRM_ERRORS,
  CRM_PRIVILEGED_ERRORS,
  crmAccess,
  describe,
  notFoundError,
} from './shared'

/**
 * CRM · Data de fechamento prevista: a política do workspace (aviso de
 * negócio em etapa avançada sem data) e a previsão de uma oportunidade.
 */

const TAGS: RouteConfig['tags'] = ['CRM · Oportunidades']
const POLICY = '/workspaces/{id}/crm/close-date-policy'

const PolicyDTO = dto('CrmCloseDatePolicy', CrmCloseDatePolicySchema)
const CloseForecastDTO = dto(
  'CrmOpportunityCloseForecast',
  CrmOpportunityCloseForecastSchema,
)

export const crmCloseForecastRoutes: RouteConfig[] = [
  {
    method: 'get',
    path: POLICY,
    tags: TAGS,
    summary: 'Política da data de fechamento',
    description: describe(
      'Se o aviso está ligado e a partir de que probabilidade uma etapa conta como avançada. A política só avisa: nada bloqueia a mudança de etapa.',
      crmAccess(null),
    ),
    responses: {
      200: { description: 'Política do workspace.', schema: PolicyDTO },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'patch',
    path: POLICY,
    tags: TAGS,
    summary: 'Alterar a política da data de fechamento',
    description: describe(
      'Liga ou desliga o aviso e muda a probabilidade mínima da etapa avançada (1 a 100).',
      crmAccess('privileged'),
    ),
    consent: true,
    body: {
      schema: UpdateCrmCloseDatePolicySchema,
      example: { warningEnabled: true, lateStageProbability: 60 },
    },
    responses: {
      200: { description: 'Política salva.', schema: PolicyDTO },
    },
    errors: CRM_PRIVILEGED_ERRORS,
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/opportunities/{opportunityId}/close-forecast',
    tags: TAGS,
    summary: 'Previsão de fechamento de uma oportunidade',
    description: describe(
      'Data prevista, valor ponderado pela probabilidade efetiva (a da oportunidade, ou a da etapa quando ela não tem) e se falta a data numa etapa avançada.',
      crmAccess('opportunities', 'VIEW'),
    ),
    params: { opportunityId: 'ID da oportunidade.' },
    responses: {
      200: { description: 'Previsão.', schema: CloseForecastDTO },
    },
    errors: [...CRM_ERRORS, notFoundError('CrmOpportunity')],
  },
]
