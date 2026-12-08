import { z } from 'zod'
import { dto } from '../../common'

/** DTOs da lista de bloqueio de comunicação (`types/crm-communication-block.d.ts`). */

const Kind = z.enum(['EMAIL', 'PHONE', 'DOMAIN'])
const Reason = z.enum([
  'MANUAL',
  'COMPLAINT',
  'LEGAL_REQUEST',
  'OPT_OUT',
  'HARD_BOUNCE',
  'COMPETITOR',
  'DO_NOT_CONTACT',
  'OTHER',
])

export const CrmCommunicationBlockDTO = dto(
  'CrmCommunicationBlock',
  z.object({
    id: z.string(),
    kind: Kind,
    value: z.string().meta({
      description:
        'Valor normalizado: e-mail em minúsculas, telefone só com dígitos e DDI (E.164 sem "+") ou domínio sem "www".',
      example: 'fulano@empresa.com',
    }),
    channelScope: z.enum(['ALL', 'EMAIL', 'WHATSAPP']),
    reason: Reason,
    note: z.string().nullable(),
    source: z.enum(['USER', 'IMPORT', 'AUTO']),
    createdById: z.string().nullable(),
    createdAt: z.iso.datetime(),
    expiresAt: z.iso.datetime().nullable(),
    removedAt: z.iso.datetime().nullable(),
    removedById: z.string().nullable(),
    removedReason: z.string().nullable(),
  }),
)

export const CrmCommunicationBlockListDTO = dto(
  'CrmCommunicationBlockList',
  z.object({
    items: z.array(CrmCommunicationBlockDTO),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
  }),
)

export const CrmCommunicationBlockImportDTO = dto(
  'CrmCommunicationBlockImport',
  z.object({
    valid: z.number().int().meta({ description: 'Linhas novas a bloquear.' }),
    invalid: z.number().int(),
    duplicatesInFile: z.number().int(),
    alreadyBlocked: z.number().int(),
    invalidRows: z.array(
      z.object({ line: z.number().int(), raw: z.string(), error: z.string() }),
    ),
    created: z.number().int().nullable().meta({
      description: 'Bloqueios criados; `null` na pré-visualização (`dryRun`).',
    }),
  }),
)

const Match = z
  .object({
    origin: z.enum(['blocklist', 'legacy_opt_out']),
    blockId: z.string().nullable(),
    kind: Kind,
    value: z.string(),
    reason: Reason,
  })
  .nullable()

export const CrmCommunicationBlockCheckDTO = dto(
  'CrmCommunicationBlockCheck',
  z.object({ blockedEmail: Match, blockedPhone: Match }),
)
