import { z } from 'zod'
import {
  DuplicateCrmMailingListSchema,
  ImportCrmMailingListMembersSchema,
  ListCrmMailingListMembersQuerySchema,
  UpdateCrmMailingListMemberSchema,
} from '@/src/schemas/crm-mailing-list.schema'
import { dto } from '../../common'
import type { RouteConfig } from '../../registry'
import {
  CrmMailingListDTO,
  CrmMailingListMemberDTO,
} from '../../schemas/crm/email'
import { CRM_ERRORS, crmAccess, describe, notFoundError } from './shared'

/**
 * CRM · Listas de e-mail: duplicar, importar e exportar membros, facetas dos
 * filtros e edição de um membro. Complementa `./email.ts`.
 */

const TAGS: RouteConfig['tags'] = ['CRM · E-mail marketing']
const LIST = '/workspaces/{id}/crm/mailing-lists/{listId}'
const LIST_ID = { listId: 'ID da lista de e-mail.' }
const LIST_NOT_FOUND = notFoundError(
  'CrmMailingList',
  'Lista inexistente no workspace',
)

const MailingListFacetsDTO = dto(
  'CrmMailingListFacets',
  z.object({
    companies: z.array(z.string()),
    locations: z.array(z.string()),
    origins: z.array(z.string()),
    counts: z.object({
      ACTIVE: z.number().int(),
      INACTIVE: z.number().int(),
      BLOCKED: z.number().int(),
    }),
  }),
)

const MailingListImportResultDTO = dto(
  'CrmMailingListImportResult',
  z.object({
    added: z.number().int().meta({ description: 'Contatos adicionados.' }),
    skipped: z.number().int().meta({
      description: 'Já estavam na lista ou repetidos no arquivo.',
    }),
    invalid: z
      .number()
      .int()
      .meta({ description: 'Sem e-mail nem telefone válidos.' }),
  }),
)

export const crmMailingListToolRoutes: RouteConfig[] = [
  {
    method: 'post',
    path: `${LIST}/duplicate`,
    tags: TAGS,
    summary: 'Duplicar uma lista',
    description: describe(
      'Cria uma cópia da lista, com ou sem os membros (`includeMembers`, padrão `true`). Sem `name`, a cópia herda o nome da lista com um sufixo.',
      crmAccess('email', 'CREATE'),
    ),
    consent: true,
    params: LIST_ID,
    body: {
      schema: DuplicateCrmMailingListSchema,
      example: { name: 'Lista de dezembro', includeMembers: true },
    },
    responses: {
      201: { description: 'Lista criada.', schema: CrmMailingListDTO },
    },
    errors: [...CRM_ERRORS, LIST_NOT_FOUND],
  },
  {
    method: 'post',
    path: `${LIST}/import`,
    tags: TAGS,
    summary: 'Importar membros para a lista',
    description: describe(
      'Até 5.000 contatos por chamada, cada um com e-mail ou telefone. Com `leadId`, o lead precisa ser do workspace (senão conta como inválido) e preenche os campos de segmentação. Quem já está na lista é ignorado.',
      crmAccess('email', 'EDIT'),
    ),
    consent: true,
    params: LIST_ID,
    body: {
      schema: ImportCrmMailingListMembersSchema,
      example: {
        members: [
          { email: 'ana@empresa.com.br', name: 'Ana', company: 'Empresa' },
        ],
      },
    },
    responses: {
      201: {
        description: 'Contagem do que entrou.',
        schema: MailingListImportResultDTO,
      },
    },
    errors: [...CRM_ERRORS, LIST_NOT_FOUND],
  },
  {
    method: 'get',
    path: `${LIST}/export`,
    tags: TAGS,
    summary: 'Exportar os membros da lista',
    description: describe(
      'CSV (`text/csv`) dos membros que passam nos filtros da query. Auditado.',
      crmAccess('email', 'VIEW'),
    ),
    params: LIST_ID,
    query: ListCrmMailingListMembersQuerySchema,
    responses: {
      200: {
        description: 'Arquivo CSV.',
        schema: { type: 'string' },
        envelope: false,
        contentType: 'text/csv',
      },
    },
    errors: [...CRM_ERRORS, LIST_NOT_FOUND],
  },
  {
    method: 'get',
    path: `${LIST}/facets`,
    tags: TAGS,
    summary: 'Valores dos filtros da lista',
    description: describe(
      'Empresas, localidades e origens distintas dos membros e a contagem por status, para montar os filtros.',
      crmAccess('email', 'VIEW'),
    ),
    params: LIST_ID,
    responses: {
      200: { description: 'Facetas.', schema: MailingListFacetsDTO },
    },
    errors: [...CRM_ERRORS, LIST_NOT_FOUND],
  },
  {
    method: 'patch',
    path: `${LIST}/members/{memberId}`,
    tags: TAGS,
    summary: 'Editar um membro da lista',
    description: describe(
      'Muda o status (`ACTIVE`, `INACTIVE`, `BLOCKED`) e os atributos do membro: nome, empresa, cidade, estado, origem, temperatura e etapa do lead. `null` limpa o campo.',
      crmAccess('email', 'EDIT'),
    ),
    consent: true,
    params: { ...LIST_ID, memberId: 'ID do membro da lista.' },
    body: {
      schema: UpdateCrmMailingListMemberSchema,
      example: { status: 'INACTIVE', temperature: 'WARM' },
    },
    responses: {
      200: {
        description: 'Membro atualizado.',
        schema: CrmMailingListMemberDTO,
      },
    },
    errors: [...CRM_ERRORS, LIST_NOT_FOUND],
  },
]
