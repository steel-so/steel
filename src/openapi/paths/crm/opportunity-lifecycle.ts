import { z } from 'zod'
import {
  CreateCrmDemoMeetingSchema,
  ListCrmDemoMeetingsSchema,
  UpdateCrmDemoMeetingSchema,
} from '@/src/schemas/crm-demo-meeting.schema'
import { ReopenCrmOpportunitySchema } from '@/src/schemas/crm-opportunity.schema'
import { dto } from '../../common'
import type { ErrorEntry, RouteConfig } from '../../registry'
import { CrmCalendarEventDTO } from '../../schemas/crm/activities'
import { CrmOpportunityDTO } from '../../schemas/crm/opportunities'
import { CrmOpportunityReopeningDTO } from '../../schemas/crm/opportunity-lifecycle'
import { CRM_ERRORS, crmAccess, describe, notFoundError } from './shared'

/**
 * CRM · Ciclo da oportunidade: demonstrações agendadas a partir do negócio e
 * reabertura de uma oportunidade perdida, com o histórico do que foi desfeito.
 */

const TAGS: RouteConfig['tags'] = ['CRM · Oportunidades']
const BASE = '/workspaces/{id}/crm'
const OPPORTUNITY = `${BASE}/opportunities/{opportunityId}`
const OPPORTUNITY_ID = { opportunityId: 'ID da oportunidade.' }

const REOPEN_NOT_ALLOWED: ErrorEntry = {
  code: 'CRM_OPPORTUNITY_REOPEN_NOT_ALLOWED',
  when: 'A oportunidade não está numa etapa perdida',
}

const ScheduledDemoDTO = dto(
  'CrmScheduledDemoMeeting',
  z.object({
    meeting: CrmCalendarEventDTO,
    leadSync: z.enum(['NOT_APPLICABLE', 'SYNCED', 'FAILED']).meta({
      description:
        'Se a reunião do funil do lead foi criada junto (o que move o lead para "Demonstração agendada"). `FAILED` deixa a demonstração agendada e avisa, em vez de descartá-la.',
    }),
  }),
)

export const crmOpportunityLifecycleRoutes: RouteConfig[] = [
  {
    method: 'get',
    path: `${BASE}/demo-meetings`,
    tags: TAGS,
    summary: 'Listar demonstrações',
    description: describe(
      'Demonstrações agendadas do workspace, com filtro por oportunidade, lead e status.',
      crmAccess('opportunities', 'VIEW'),
    ),
    query: ListCrmDemoMeetingsSchema,
    responses: {
      200: {
        description: 'Demonstrações.',
        schema: z.array(CrmCalendarEventDTO),
      },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'patch',
    path: `${BASE}/demo-meetings/{eventId}`,
    tags: TAGS,
    summary: 'Reagendar, cancelar ou concluir uma demonstração',
    description: describe(
      'O campo `action` escolhe a operação: `reschedule` (com `startsAt` e `endsAt` opcional), `cancel` ou `complete`.',
      crmAccess('opportunities', 'EDIT'),
    ),
    consent: true,
    params: { eventId: 'ID da demonstração (evento do calendário).' },
    body: {
      schema: UpdateCrmDemoMeetingSchema,
      example: { action: 'cancel' },
    },
    responses: {
      200: {
        description: 'Demonstração atualizada.',
        schema: CrmCalendarEventDTO,
      },
    },
    errors: [...CRM_ERRORS, notFoundError('CrmDemoMeeting')],
  },
  {
    method: 'get',
    path: `${OPPORTUNITY}/demo-meetings`,
    tags: TAGS,
    summary: 'Demonstrações da oportunidade',
    description: describe(
      'Demonstrações agendadas para o negócio.',
      crmAccess('opportunities', 'VIEW'),
    ),
    params: OPPORTUNITY_ID,
    responses: {
      200: {
        description: 'Demonstrações.',
        schema: z.array(CrmCalendarEventDTO),
      },
    },
    errors: [...CRM_ERRORS, notFoundError('CrmOpportunity')],
  },
  {
    method: 'post',
    path: `${OPPORTUNITY}/demo-meetings`,
    tags: TAGS,
    summary: 'Agendar uma demonstração',
    description: describe(
      'Agenda a demonstração do negócio; sem `endsAt`, dura 45 minutos. Quando a oportunidade tem lead, a reunião do funil também é criada e `leadSync` informa como foi.',
      crmAccess('opportunities', 'EDIT'),
    ),
    consent: true,
    params: OPPORTUNITY_ID,
    body: {
      schema: CreateCrmDemoMeetingSchema,
      example: {
        startsAt: '2026-12-10T14:00:00.000Z',
        attendees: ['cliente@empresa.com.br'],
        format: 'ONLINE',
      },
    },
    responses: {
      201: {
        description: 'Demonstração agendada.',
        schema: ScheduledDemoDTO,
      },
    },
    errors: [...CRM_ERRORS, notFoundError('CrmOpportunity')],
  },
  {
    method: 'post',
    path: `${OPPORTUNITY}/reopen`,
    tags: TAGS,
    summary: 'Reabrir uma oportunidade perdida',
    description: describe(
      'Leva a oportunidade perdida de volta para uma etapa aberta (a escolhida em `stageId` ou a primeira do funil) e guarda o motivo, a etapa e o motivo de perda anteriores no histórico de reaberturas.',
      crmAccess('opportunities', 'EDIT'),
    ),
    consent: true,
    params: OPPORTUNITY_ID,
    body: {
      schema: ReopenCrmOpportunitySchema,
      example: { reason: 'O cliente voltou a pedir proposta' },
    },
    responses: {
      200: {
        description: 'Oportunidade reaberta.',
        schema: CrmOpportunityDTO,
      },
    },
    errors: [
      ...CRM_ERRORS,
      notFoundError('CrmOpportunity'),
      REOPEN_NOT_ALLOWED,
    ],
  },
  {
    method: 'get',
    path: `${OPPORTUNITY}/reopenings`,
    tags: TAGS,
    summary: 'Histórico de reaberturas',
    description: describe(
      'Cada reabertura, do mais novo para o mais antigo, com o que foi desfeito.',
      crmAccess('opportunities', 'VIEW'),
    ),
    params: OPPORTUNITY_ID,
    responses: {
      200: {
        description: 'Reaberturas.',
        schema: z.array(CrmOpportunityReopeningDTO),
      },
    },
    errors: [...CRM_ERRORS, notFoundError('CrmOpportunity')],
  },
]
