import { z } from 'zod'
import {
  UpdateCrmNotificationLimitsSchema,
  UpdateCrmNotificationPreferencesSchema,
} from '@/src/schemas/crm-notification.schema'
import type { RouteConfig } from '../../registry'
import {
  CrmNotificationLimitsDTO,
  CrmNotificationPreferenceDTO,
} from '../../schemas/crm/notifications'
import {
  CRM_ERRORS,
  CRM_PRIVILEGED_ERRORS,
  crmAccess,
  describe,
} from './shared'

/** CRM · Configurações — catálogo de notificações (preferências e limites). */
export const crmNotificationRoutes: RouteConfig[] = [
  {
    method: 'get',
    path: '/workspaces/{id}/crm/notification-preferences',
    tags: ['CRM · Configurações'],
    summary: 'Listar preferências de notificação do CRM',
    description: describe(
      'Os tipos de aviso do CRM com o canal efetivo do usuário (app e e-mail), se o gestor os tornou obrigatórios ou os desativou.',
      crmAccess(null),
    ),
    responses: {
      200: {
        description: 'Preferências.',
        schema: z.array(CrmNotificationPreferenceDTO),
      },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'put',
    path: '/workspaces/{id}/crm/notification-preferences',
    tags: ['CRM · Configurações'],
    summary: 'Salvar preferências de notificação do CRM',
    description: describe(
      'Muda o canal de um ou mais tipos. Silenciar no app um tipo obrigatório devolve 422 e nada é salvo.',
      crmAccess(null),
    ),
    body: UpdateCrmNotificationPreferencesSchema,
    responses: {
      200: {
        description: 'Lista completa atualizada.',
        schema: z.array(CrmNotificationPreferenceDTO),
      },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/notification-settings',
    tags: ['CRM · Configurações'],
    summary: 'Obter os limites de notificação do CRM',
    description: describe(
      'Limites do gestor: chave geral, tipos desativados e obrigatórios, teto diário por usuário e horário de silêncio. Sem registro salvo, devolve os padrões com `isDefault: true`.',
      crmAccess(null),
    ),
    responses: {
      200: { description: 'Limites.', schema: CrmNotificationLimitsDTO },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'patch',
    path: '/workspaces/{id}/crm/notification-settings',
    tags: ['CRM · Configurações'],
    summary: 'Atualizar os limites de notificação do CRM',
    description: describe(
      'Atualização parcial — informe ao menos um campo. O horário de silêncio (America/Sao_Paulo) é enviado em par, início e fim; `null` nos dois o desliga.',
      crmAccess('privileged'),
    ),
    consent: true,
    body: UpdateCrmNotificationLimitsSchema,
    responses: {
      200: {
        description: 'Limites atualizados.',
        schema: CrmNotificationLimitsDTO,
      },
    },
    errors: CRM_PRIVILEGED_ERRORS,
  },
]
