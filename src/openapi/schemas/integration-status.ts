import { z } from 'zod'
import {
  INTEGRATION_KINDS,
  INTEGRATION_STATUSES,
} from '@/src/lib/integrations/registry'
import { dto } from '../common'

/** DTOs da visão unificada de status (`src/lib/integrations/registry.ts`). */

export const IntegrationViewDTO = dto(
  'IntegrationView',
  z.object({
    kind: z.enum(INTEGRATION_KINDS),
    id: z.string(),
    provider: z.string().meta({
      description: 'Provedor dentro do tipo (`INSTAGRAM`, `ZAPI`, `SLACK`…).',
    }),
    name: z.string(),
    status: z.enum(INTEGRATION_STATUSES),
    statusLabel: z.string(),
    reason: z.string().nullable().meta({
      description: 'Explicação em pt-BR; `null` quando está tudo certo.',
    }),
    tokenExpiresAt: z.iso.datetime().nullable(),
    lastSyncAt: z.iso.datetime().nullable(),
    lastAttemptAt: z.iso.datetime().nullable(),
    lastError: z.string().nullable(),
    reconnectStrategy: z.enum([
      'OAUTH_REDIRECT',
      'ZAPI_QR',
      'META_REFRESH',
      'REVALIDATE',
      'NONE',
    ]),
    canReconnect: z.boolean(),
    canSync: z.boolean(),
    ownerId: z.string().nullable(),
    manageUrl: z.string().meta({
      description: 'Onde gerenciar, relativo a `/{workspace-slug}`.',
    }),
    alert: z.enum(['ERROR', 'TOKEN_EXPIRING']).nullable(),
  }),
)

export const IntegrationReconnectOutcomeDTO = dto(
  'IntegrationReconnectOutcome',
  z.object({
    strategy: z.enum([
      'OAUTH_REDIRECT',
      'ZAPI_QR',
      'META_REFRESH',
      'REVALIDATE',
      'NONE',
    ]),
    ok: z.boolean().meta({
      description:
        'A conexão voltou a funcionar, sem precisar de redirecionamento.',
    }),
    redirectUrl: z.string().nullable().meta({
      description:
        'Para onde o navegador vai terminar a reconexão (consentimento OAuth, QR Code, ajustes).',
    }),
    message: z.string(),
  }),
)

export const IntegrationSyncOutcomeDTO = dto(
  'IntegrationSyncOutcome',
  z.object({ ok: z.boolean(), message: z.string() }),
)
