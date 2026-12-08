import { z } from 'zod'
import { V1PageQuerySchema } from '@/src/lib/api/v1-pagination'
import { CRM_OPPORTUNITY_LOSS_REASONS } from '@/src/lib/crm-opportunity-loss-reason'
import { CrmLeadStageEnum } from '@/src/schemas/crm-lead.schema'
import {
  DocumentKindSchema,
  DocumentStatusSchema,
} from '@/src/schemas/document.schema'
import { SdCustomerKindEnum } from '@/src/schemas/sd-customer.schema'
import {
  SdKbStatusEnum,
  SdKbVisibilityEnum,
} from '@/src/schemas/sd-kb-article.schema'
import { SdTicketTypeEnum } from '@/src/schemas/sd-rule.schema'
import { SD_PHASE_CATEGORIES } from '@/src/schemas/sd-ticket.schema'
import { SD_MESSAGE_MAX_LENGTH } from '@/src/schemas/sd-ticket-message.schema'

/**
 * Inputs of the public API v1 (`app/api/v1/**`, ADR 0035) that differ from
 * the app's. Bodies the app already validates (create ticket, create lead,
 * move phase) reuse the existing schema; these cover the v1 query strings
 * (cursor pagination + a curated set of filters) and the few bodies v1
 * shapes for the CLI.
 */

const blank = (value: unknown) =>
  value === '' || value === null ? undefined : value

/** `a,b` or a repeated key → list; empty → absent. */
function csv(value: unknown): unknown {
  if (value === undefined || value === null || value === '') return undefined
  const items = (Array.isArray(value) ? value : [value])
    .flatMap((item) => String(item).split(','))
    .map((item) => item.trim())
    .filter(Boolean)
  return items.length > 0 ? items : undefined
}

const id = z.string().min(1).max(64)
const idList = (description: string) =>
  z.preprocess(csv, z.array(id).max(100).optional().meta({ description }))

/* ------------------------------------------------------------------ */
/* ServiceDesk                                                          */
/* ------------------------------------------------------------------ */

/** Phase categories that close a ticket (listed only on request). */
export const V1_CLOSED_PHASE_CATEGORIES = [
  'RESOLVED',
  'CLOSED',
  'CANCELED',
] as const

export const ListV1SdTicketsSchema = V1PageQuerySchema.extend({
  status: z.preprocess(
    csv,
    z.array(z.enum(SD_PHASE_CATEGORIES)).optional().meta({
      description:
        'Categorias de fase, em CSV: NEW, IN_PROGRESS, WAITING, RESOLVED, CLOSED, CANCELED. Omitido = só os abertos (NEW, IN_PROGRESS, WAITING).',
    }),
  ),
  type: z.preprocess(
    csv,
    z.array(SdTicketTypeEnum).optional().meta({
      description: 'Tipos, em CSV: INCIDENT, SERVICE_REQUEST, CHANGE, PROBLEM.',
    }),
  ),
  phaseId: idList('Ids de fase, em CSV.'),
  priorityId: idList('Ids de prioridade, em CSV.'),
  assigneeId: idList(
    'Responsáveis, em CSV: ids de usuário, `me` (você) e `unassigned` (sem responsável).',
  ),
  q: z.preprocess(
    blank,
    z
      .string()
      .trim()
      .max(200)
      .optional()
      .meta({ description: 'Texto no título, na descrição ou no código.' }),
  ),
})
export type ListV1SdTicketsDTO = z.infer<typeof ListV1SdTicketsSchema>

export const CreateV1SdTicketCommentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Escreva o comentário')
    .max(SD_MESSAGE_MAX_LENGTH, 'Mensagem muito longa'),
  visibility: z.enum(['PUBLIC', 'INTERNAL']).default('PUBLIC').meta({
    description:
      '`PUBLIC` aparece para o solicitante; `INTERNAL` só para os agentes.',
  }),
})
export type CreateV1SdTicketCommentDTO = z.infer<
  typeof CreateV1SdTicketCommentSchema
>

export const ListV1SdCatalogSchema = V1PageQuerySchema.extend({
  ticketType: z.preprocess(
    blank,
    SdTicketTypeEnum.optional().meta({
      description: 'Só os itens que aparecem neste tipo de chamado.',
    }),
  ),
})
export type ListV1SdCatalogDTO = z.infer<typeof ListV1SdCatalogSchema>

export const ListV1SdPhasesSchema = V1PageQuerySchema.extend({
  ticketType: z.preprocess(
    blank,
    SdTicketTypeEnum.optional().meta({
      description:
        'Só as fases deste tipo de chamado (INCIDENT, SERVICE_REQUEST, CHANGE, PROBLEM). Omitido = todos os tipos.',
    }),
  ),
})
export type ListV1SdPhasesDTO = z.infer<typeof ListV1SdPhasesSchema>

/* ------------------------------------------------------------------ */
/* CRM                                                                  */
/* ------------------------------------------------------------------ */

export const ListV1CrmLeadsSchema = V1PageQuerySchema.extend({
  stage: z.preprocess(blank, CrmLeadStageEnum.optional()),
})
export type ListV1CrmLeadsDTO = z.infer<typeof ListV1CrmLeadsSchema>

/** Rows accepted by `POST /api/v1/crm/leads/import`. */
export const V1_LEAD_IMPORT_MAX_ROWS = 5000
/** 5 MB of CSV is far more than 5,000 lead rows need. */
export const V1_LEAD_IMPORT_MAX_BYTES = 5 * 1024 * 1024

export const ImportV1CrmLeadsQuerySchema = z.object({
  source: z.preprocess(
    blank,
    z.string().trim().min(1).max(100).optional().meta({
      description:
        'Origem das linhas sem a coluna `source`/`origem` preenchida. Padrão: `API`.',
    }),
  ),
})
export type ImportV1CrmLeadsQueryDTO = z.infer<
  typeof ImportV1CrmLeadsQuerySchema
>

export const ListV1CrmOpportunitiesSchema = V1PageQuerySchema.extend({
  pipelineId: z.preprocess(blank, id.optional()),
  stageId: z.preprocess(blank, id.optional()),
  productId: z.preprocess(blank, id.optional()),
  lossReason: z.preprocess(
    blank,
    z.enum(CRM_OPPORTUNITY_LOSS_REASONS).optional(),
  ),
})
export type ListV1CrmOpportunitiesDTO = z.infer<
  typeof ListV1CrmOpportunitiesSchema
>

export const MoveV1CrmOpportunityStageSchema = z.object({
  stageId: id.meta({ description: 'Etapa de destino.' }),
  pipelineId: id.optional().meta({
    description:
      'Funil da etapa, quando a oportunidade muda de funil. Omitido = o funil atual.',
  }),
  lossReason: z.enum(CRM_OPPORTUNITY_LOSS_REASONS).optional().meta({
    description:
      'Motivo da perda. Obrigatório ao mover para uma etapa perdida.',
  }),
  lossDetail: z.string().trim().max(1000).optional(),
  lossResumeAt: z.coerce.date().optional().meta({
    description: 'Data de retomada, só para o motivo PROJECT_POSTPONED.',
  }),
})
export type MoveV1CrmOpportunityStageDTO = z.infer<
  typeof MoveV1CrmOpportunityStageSchema
>

/* ------------------------------------------------------------------ */
/* Comunicação (WhatsApp)                                               */
/* ------------------------------------------------------------------ */

export const WHATSAPP_TEMPLATE_STATUSES = [
  'APPROVED',
  'PENDING',
  'REJECTED',
  'PAUSED',
  'DISABLED',
] as const

export const ListV1WhatsAppTemplatesSchema = V1PageQuerySchema.extend({
  status: z.preprocess(
    blank,
    z
      .enum([...WHATSAPP_TEMPLATE_STATUSES, 'ALL'])
      .default('APPROVED')
      .meta({ description: 'Situação na Meta. `ALL` = todas.' }),
  ),
  connectionId: z.preprocess(blank, id.optional()),
})
export type ListV1WhatsAppTemplatesDTO = z.infer<
  typeof ListV1WhatsAppTemplatesSchema
>

export const ListV1WhatsAppWaitingConversationsSchema =
  V1PageQuerySchema.extend({
    connectionId: z.preprocess(
      blank,
      id.optional().meta({ description: 'Só as conversas desta conexão.' }),
    ),
    teamId: z.preprocess(
      blank,
      id.optional().meta({ description: 'Só a fila desta equipe.' }),
    ),
  })
export type ListV1WhatsAppWaitingConversationsDTO = z.infer<
  typeof ListV1WhatsAppWaitingConversationsSchema
>

/** E.164: optional `+`, country code and number, 8–15 digits. */
const E164 = /^\+?[1-9]\d{7,14}$/

const v1WhatsAppDestination = {
  conversationId: id.optional().meta({
    description:
      'Conversa existente. Ou informe `contactId` + `connectionId`, ou `to`.',
  }),
  contactId: id.optional().meta({
    description:
      'Contato. Com `connectionId`, usa a conversa aberta do contato ou abre uma.',
  }),
  to: z
    .string()
    .regex(E164, 'Informe o número no formato E.164, com DDI (+5511999990000)')
    .optional()
    .meta({
      description:
        'Número em E.164 (`+5511999990000`). Acha ou cria o contato e a conversa. `connectionId` é opcional: sem ele, usa a única conexão do workspace.',
      example: '+5511999990000',
    }),
  connectionId: id.optional().meta({ description: 'Conexão que envia.' }),
}

/** Exactly one way to say where a WhatsApp message goes. */
const hasV1WhatsAppDestination = (data: {
  conversationId?: string
  contactId?: string
  to?: string
  connectionId?: string
}) => {
  if (data.conversationId) {
    return !data.contactId && !data.to && !data.connectionId
  }
  if (data.to) return !data.contactId
  return !!data.contactId && !!data.connectionId
}

const v1WhatsAppDestinationIssue = {
  message:
    'Informe um destino: conversationId, contactId e connectionId, ou to',
  path: ['conversationId'],
}

export const SendV1WhatsAppTemplateSchema = z
  .object({
    ...v1WhatsAppDestination,
    templateName: z.string().min(1),
    language: z.string().min(1).max(20).meta({ example: 'pt_BR' }),
    components: z.array(z.unknown()).optional().meta({
      description: 'Componentes da Cloud API (variáveis do corpo, cabeçalho).',
    }),
  })
  .refine(hasV1WhatsAppDestination, v1WhatsAppDestinationIssue)
export type SendV1WhatsAppTemplateDTO = z.infer<
  typeof SendV1WhatsAppTemplateSchema
>

export const SendV1WhatsAppTextSchema = z
  .object({
    ...v1WhatsAppDestination,
    text: z.string().min(1, 'Mensagem não pode ser vazia').max(4096).meta({
      description: 'Texto da mensagem (até 4096 caracteres).',
    }),
    replyToMessageId: id.optional().meta({
      description: 'Mensagem da conversa que esta responde (citação).',
    }),
  })
  .refine(hasV1WhatsAppDestination, v1WhatsAppDestinationIssue)
export type SendV1WhatsAppTextDTO = z.infer<typeof SendV1WhatsAppTextSchema>

export const SendV1WhatsAppMediaSchema = z
  .object({
    ...v1WhatsAppDestination,
    type: z.enum(['IMAGE', 'AUDIO', 'VIDEO', 'DOCUMENT']).meta({
      description: 'Tipo do arquivo.',
    }),
    mediaUrl: z.url().meta({
      description:
        'URL https pública do arquivo. O WhatsApp baixa dela na hora do envio.',
    }),
    caption: z.string().max(1024).optional().meta({
      description: 'Legenda (imagem, vídeo e documento).',
    }),
    fileName: z.string().max(255).optional().meta({
      description: 'Nome exibido do documento.',
    }),
    replyToMessageId: id.optional().meta({
      description: 'Mensagem da conversa que esta responde (citação).',
    }),
  })
  .refine(hasV1WhatsAppDestination, v1WhatsAppDestinationIssue)
export type SendV1WhatsAppMediaDTO = z.infer<typeof SendV1WhatsAppMediaSchema>

/* ------------------------------------------------------------------ */
/* Registers, knowledge base and documents                              */
/* ------------------------------------------------------------------ */

const text = (description: string) =>
  z.preprocess(
    blank,
    z.string().trim().max(200).optional().meta({ description }),
  )

const boolFlag = (description: string) =>
  z.preprocess(
    (value) =>
      value === 'true' ? true : value === 'false' ? false : blank(value),
    z.boolean().optional().meta({ description }),
  )

export const ListV1CrmPeopleSchema = V1PageQuerySchema.extend({
  companyId: text('Só as pessoas desta empresa do CRM.'),
})
export type ListV1CrmPeopleDTO = z.infer<typeof ListV1CrmPeopleSchema>

export const ListV1CrmCompaniesSchema = V1PageQuerySchema.extend({
  icp: boolFlag('`true`: só as empresas do perfil de cliente ideal (ICP).'),
})
export type ListV1CrmCompaniesDTO = z.infer<typeof ListV1CrmCompaniesSchema>

export const ListV1CrmDocumentsSchema = V1PageQuerySchema.extend({
  kind: z.preprocess(
    blank,
    DocumentKindSchema.optional().meta({ description: 'Tipo do documento.' }),
  ),
  status: z.preprocess(
    blank,
    DocumentStatusSchema.optional().meta({ description: 'Status.' }),
  ),
  q: text('Texto no título.'),
  ownerId: text('Id do responsável.'),
  companyId: text('Id da empresa do CRM.'),
  personId: text('Id da pessoa do CRM.'),
  opportunityId: text('Id da oportunidade.'),
  leadId: text('Id do lead.'),
  isTemplate: boolFlag('`true`: lista os modelos em vez dos documentos.'),
})
export type ListV1CrmDocumentsDTO = z.infer<typeof ListV1CrmDocumentsSchema>

export const ListV1SdCustomersSchema = V1PageQuerySchema.extend({
  q: text('Texto no nome, fantasia, documento, e-mail ou cidade.'),
  kind: z.preprocess(
    blank,
    SdCustomerKindEnum.optional().meta({
      description: '`CLIENT` (pessoa) ou `COMPANY` (empresa).',
    }),
  ),
  active: boolFlag('Filtra por ativos (`true`) ou inativos (`false`).'),
  state: text('UF com 2 letras.'),
  city: text('Cidade.'),
})
export type ListV1SdCustomersDTO = z.infer<typeof ListV1SdCustomersSchema>

export const ListV1SdContactsSchema = V1PageQuerySchema.extend({
  q: text('Texto no nome, cargo, e-mail, telefone ou WhatsApp.'),
  customerId: text('Só os contatos vinculados a este cliente/empresa.'),
  active: boolFlag('Filtra por ativos (`true`) ou inativos (`false`).'),
})
export type ListV1SdContactsDTO = z.infer<typeof ListV1SdContactsSchema>

export const ListV1SdKbArticlesSchema = V1PageQuerySchema.extend({
  q: text('Busca com relevância no título e no texto (máx. 50 resultados).'),
  status: z.preprocess(
    blank,
    SdKbStatusEnum.optional().meta({
      description: 'Só na busca (`q`): `DRAFT` ou `PUBLISHED`.',
    }),
  ),
  visibility: z.preprocess(
    blank,
    SdKbVisibilityEnum.optional().meta({
      description: 'Só na busca (`q`): `INTERNAL` ou `PORTAL`.',
    }),
  ),
  categoryId: text('Só na busca (`q`): id da categoria.'),
  tag: text('Só na busca (`q`): uma tag.'),
})
export type ListV1SdKbArticlesDTO = z.infer<typeof ListV1SdKbArticlesSchema>
