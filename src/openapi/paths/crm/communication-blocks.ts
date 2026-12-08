import { z } from 'zod'
import {
  CheckCrmCommunicationBlocksSchema,
  CreateCrmCommunicationBlockSchema,
  ImportCrmCommunicationBlocksSchema,
  ListCrmCommunicationBlocksSchema,
  UnblockCrmCommunicationBlockSchema,
} from '@/src/schemas/crm-communication-block.schema'
import type { ErrorEntry, RouteConfig } from '../../registry'
import {
  CrmCommunicationBlockCheckDTO,
  CrmCommunicationBlockDTO,
  CrmCommunicationBlockImportDTO,
  CrmCommunicationBlockListDTO,
} from '../../schemas/crm/communication-blocks'
import {
  CRM_ERRORS,
  CRM_PRIVILEGED_ERRORS,
  crmAccess,
  describe,
} from './shared'

/**
 * CRM · Lista de bloqueio de comunicação — alvos (e-mail, telefone ou
 * domínio) que a empresa não quer contatar. O guard central
 * (`CrmCommunicationBlockService`) é consultado por campanhas, newsletters,
 * cadências, workflows, transmissões, respostas automáticas e envios manuais.
 * Bloquear nunca apaga dados; desbloquear mantém o histórico.
 */

const TAGS: RouteConfig['tags'] = ['CRM · Lista de bloqueio']
const BASE = '/workspaces/{id}/crm/communication-blocks'

const BLOCK_NOT_FOUND: ErrorEntry = {
  code: 'CRM_COMMUNICATION_BLOCK_NOT_FOUND',
  when: 'Bloqueio inexistente no workspace ou já removido',
}
const BLOCK_EXISTS: ErrorEntry = {
  code: 'CRM_COMMUNICATION_BLOCK_EXISTS',
  when: 'Já existe um bloqueio ativo para o mesmo alvo e canal',
}

export const crmCommunicationBlockRoutes: RouteConfig[] = [
  {
    method: 'get',
    path: BASE,
    tags: TAGS,
    summary: 'Listar a lista de bloqueio',
    description: describe(
      'Bloqueios do workspace, do mais novo ao mais antigo. Filtros por busca (valor ou observação), tipo, motivo e origem; `includeRemoved=true` inclui os desbloqueados (histórico).',
      crmAccess(null),
    ),
    query: ListCrmCommunicationBlocksSchema,
    responses: {
      200: {
        description: 'Página de bloqueios.',
        schema: CrmCommunicationBlockListDTO,
      },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'post',
    path: BASE,
    tags: TAGS,
    summary: 'Bloquear um contato',
    description: describe(
      'Adiciona um alvo à lista. O valor é normalizado: e-mail em minúsculas, telefone em dígitos com DDI (com e sem `55` casam) e domínio sem `www`.',
      crmAccess('privileged'),
    ),
    consent: true,
    body: {
      schema: CreateCrmCommunicationBlockSchema,
      example: {
        kind: 'EMAIL',
        value: 'Fulano@Empresa.com',
        channelScope: 'ALL',
        reason: 'LEGAL_REQUEST',
        note: 'Pedido por ofício',
      },
    },
    responses: {
      201: {
        description: 'Bloqueio criado.',
        schema: CrmCommunicationBlockDTO,
      },
    },
    errors: [...CRM_PRIVILEGED_ERRORS, BLOCK_EXISTS],
  },
  {
    method: 'post',
    path: `${BASE}/import`,
    tags: TAGS,
    summary: 'Importar bloqueios por CSV',
    description: describe(
      'Colunas aceitas (cabeçalho em pt-BR ou EN): `valor`, `tipo`, `canal`, `motivo`, `observacao`. Sem cabeçalho, a primeira coluna é o valor e o tipo é inferido. Com `dryRun: true` nada é gravado: devolve só as contagens (novos, inválidos, repetidos no arquivo e já bloqueados).',
      crmAccess('privileged'),
    ),
    consent: true,
    body: ImportCrmCommunicationBlocksSchema,
    responses: {
      200: {
        description: 'Contagens e, fora do `dryRun`, quantos foram criados.',
        schema: CrmCommunicationBlockImportDTO,
      },
    },
    errors: CRM_PRIVILEGED_ERRORS,
  },
  {
    method: 'get',
    path: `${BASE}/export`,
    tags: TAGS,
    summary: 'Exportar a lista de bloqueio',
    description: describe(
      'CSV (`text/csv`) com os bloqueios ativos. Auditado.',
      crmAccess(null),
    ),
    responses: {
      200: {
        description: 'Arquivo CSV.',
        schema: { type: 'string' },
        envelope: false,
        contentType: 'text/csv',
      },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'post',
    path: `${BASE}/check`,
    tags: TAGS,
    summary: 'Consultar bloqueio de vários registros',
    description: describe(
      'Recebe até 200 itens (`key`, `email`, `phone`) e devolve um objeto por `key` só para os bloqueados (selo "Bloqueado" nas listas). Considera a lista, os descadastros e as expirações. Somente leitura.',
      crmAccess(null),
    ),
    body: CheckCrmCommunicationBlocksSchema,
    responses: {
      200: {
        description: 'Itens bloqueados, indexados por `key`.',
        schema: z.record(z.string(), CrmCommunicationBlockCheckDTO),
      },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'post',
    path: `${BASE}/{blockId}/unblock`,
    tags: TAGS,
    summary: 'Desbloquear',
    description: describe(
      'Desbloqueia com um motivo obrigatório. A linha é mantida como histórico (`removedAt`, `removedById`, `removedReason`).',
      crmAccess('privileged'),
    ),
    consent: true,
    params: { blockId: { description: 'ID do bloqueio.' } },
    body: UnblockCrmCommunicationBlockSchema,
    responses: {
      200: {
        description: 'Bloqueio removido.',
        schema: CrmCommunicationBlockDTO,
      },
    },
    errors: [...CRM_PRIVILEGED_ERRORS, BLOCK_NOT_FOUND],
  },
]
