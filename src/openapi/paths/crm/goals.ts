import { z } from 'zod'
import {
  CreateCrmGoalSchema,
  CrmGoalHistoryQuerySchema,
  CrmGoalRankingQuerySchema,
  ListCrmGoalsSchema,
  UpdateCrmGoalSchema,
} from '@/src/schemas/crm-goal.schema'
import type { RouteConfig } from '../../registry'
import {
  CrmGoalHistoryDTO,
  CrmGoalProgressDTO,
  CrmGoalRankingDTO,
  CrmGoalTeamOptionDTO,
} from '../../schemas/crm/goals'
import { CRM_ERRORS, crmAccess, describe, notFoundError } from './shared'

const TAG = ['CRM · Metas'] as const
const GOAL_PARAM = { goalId: 'ID da meta.' }
const GOAL_NOT_FOUND = notFoundError(
  'CrmGoal',
  'Meta inexistente, de outro workspace ou fora da visão do solicitante',
)
const ACCESS = crmAccess(null)

/** CRM · Metas — `goals/**`. */
export const crmGoalRoutes: RouteConfig[] = [
  {
    method: 'get',
    path: '/workspaces/{id}/crm/goals',
    tags: [...TAG],
    summary: 'Listar metas com progresso',
    description: describe(
      [
        'Metas visíveis ao solicitante, cada uma medida no período corrente (America/Sao_Paulo): `achieved`, `pct`, `remaining`, tempo restante e `pace`.',
        '',
        'Membros veem as próprias metas e as das equipes de que participam; OWNER/ADMIN veem todas. Tipos: `LEADS_CAPTURED`, `LEADS_WORKED`, `LEADS_QUALIFIED`, `MEETINGS_DONE`, `PROPOSALS_SENT`, `CONTRACTS_SIGNED`, `CAMPAIGNS_SENT`, `SALES_WON`, `SALES_VALUE`, `MRR`.',
      ].join('\n'),
      ACCESS,
    ),
    query: ListCrmGoalsSchema,
    responses: {
      200: { description: 'Metas.', schema: z.array(CrmGoalProgressDTO) },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/goals',
    tags: [...TAG],
    summary: 'Criar meta',
    description: describe(
      'Meta individual (`scope: USER`, padrão: o próprio solicitante) ou de equipe (`scope: TEAM` + `teamId`). Membros só criam metas para si; metas para outras pessoas ou para equipes exigem OWNER/ADMIN. O período vem da `periodicity` (`DAILY`, `WEEKLY`, `MONTHLY`, `QUARTERLY`, `YEARLY`); `customStartsAt`/`customEndsAt` fixam um intervalo próprio.',
      ACCESS,
    ),
    consent: true,
    body: CreateCrmGoalSchema,
    responses: {
      201: { description: 'Meta criada.', schema: CrmGoalProgressDTO },
    },
    errors: [
      ...CRM_ERRORS,
      {
        code: 'VALIDATION_ERROR',
        when: 'Responsável fora do workspace ou equipe inexistente',
      },
    ],
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/goals/{goalId}',
    tags: [...TAG],
    summary: 'Detalhar meta',
    description: ACCESS,
    params: GOAL_PARAM,
    responses: { 200: { description: 'Meta.', schema: CrmGoalProgressDTO } },
    errors: [...CRM_ERRORS, GOAL_NOT_FOUND],
  },
  {
    method: 'patch',
    path: '/workspaces/{id}/crm/goals/{goalId}',
    tags: [...TAG],
    summary: 'Atualizar meta',
    description: describe(
      'Edita nome, valor, periodicidade, intervalo e ativação; tipo e responsável não mudam. Metas vindas de cotas mantêm a cota em sincronia (valor). Só OWNER/ADMIN, ou o dono de uma meta individual.',
      ACCESS,
    ),
    consent: true,
    params: GOAL_PARAM,
    body: UpdateCrmGoalSchema,
    responses: {
      200: { description: 'Meta atualizada.', schema: CrmGoalProgressDTO },
    },
    errors: [...CRM_ERRORS, GOAL_NOT_FOUND],
  },
  {
    method: 'delete',
    path: '/workspaces/{id}/crm/goals/{goalId}',
    tags: [...TAG],
    summary: 'Excluir meta',
    description: describe(
      'Exclusão lógica; o histórico fica. Mesma regra de edição.',
      ACCESS,
    ),
    consent: true,
    params: GOAL_PARAM,
    responses: { 200: { description: 'Meta excluída.', schema: null } },
    errors: [...CRM_ERRORS, GOAL_NOT_FOUND],
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/goals/history',
    tags: [...TAG],
    summary: 'Histórico de cumprimento',
    description: describe(
      'Fechamentos de período gravados pelo worker (alvo, realizado, %, data), a sequência (`streak`) e o resumo por vendedor (`perUser`). Respeita a visão de cada membro.',
      ACCESS,
    ),
    query: CrmGoalHistoryQuerySchema,
    responses: {
      200: { description: 'Histórico.', schema: CrmGoalHistoryDTO },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/goals/ranking',
    tags: [...TAG],
    summary: 'Ranking da equipe por tipo de meta',
    description: describe(
      'Resultado de cada membro no tipo escolhido, no período corrente da periodicidade, do maior ao menor, com a meta individual quando existe.',
      ACCESS,
    ),
    query: CrmGoalRankingQuerySchema,
    responses: { 200: { description: 'Ranking.', schema: CrmGoalRankingDTO } },
    errors: CRM_ERRORS,
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/goals/teams',
    tags: [...TAG],
    summary: 'Equipes para metas',
    description: describe(
      'Equipes do workspace (as mesmas do módulo Comunicação) que o solicitante pode usar; OWNER/ADMIN veem todas.',
      ACCESS,
    ),
    responses: {
      200: { description: 'Equipes.', schema: z.array(CrmGoalTeamOptionDTO) },
    },
    errors: CRM_ERRORS,
  },
]
