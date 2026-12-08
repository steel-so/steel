import { z } from 'zod'
import {
  CrmCustomerFiltersSchema,
  ListCrmCustomersSchema,
} from '@/src/schemas/crm-customer.schema'
import {
  CreateCrmCustomerOpportunitySchema,
  ListCrmRenewalsSchema,
  UpdateCrmRenewalStatusSchema,
} from '@/src/schemas/crm-customer-growth.schema'
import {
  CreateCrmCustomerContractSchema,
  CreateCrmCustomerFromLeadSchema,
  CreateCrmCustomerSchema,
  ListCrmCustomerRecordsSchema,
  SetCrmCustomerStatusSchema,
  UpdateCrmCustomerContractSchema,
  UpdateCrmCustomerSchema,
} from '@/src/schemas/crm-customer-record.schema'
import type { ErrorEntry, RouteConfig } from '../../registry'
import {
  CrmCustomerContractDTO,
  CrmCustomerDetailDTO,
  CrmCustomerFromLeadDTO,
  CrmCustomerLeadLinkDTO,
  CrmCustomerOpportunitiesDTO,
  CrmCustomerOptionsDTO,
  CrmCustomerRecordListDTO,
  CrmCustomersPageDTO,
  CrmRecommendationsDTO,
  CrmRenewalBoardDTO,
} from '../../schemas/crm/customers'
import { CRM_ERRORS, crmAccess, describe } from './shared'

/**
 * CRM · Clientes: visão calculada das empresas e pessoas com ao menos uma
 * oportunidade ganha. Não há entidade "cliente": tudo vem dos negócios.
 */

const TAGS: RouteConfig['tags'] = ['CRM · Clientes']
const BASE = '/workspaces/{id}/crm/customers'

const ACCESS = crmAccess('companies', 'VIEW')
const ACCESS_NOTE =
  'Para empresas exige `companies` × `VIEW`; para pessoas, `people` × `VIEW`; em "todos", as duas.'

const CUSTOMER_ID = 'ID do cliente.'
const CONTRACT_ID = 'ID do contrato.'
const RECORD_VIEW = crmAccess('companies', 'VIEW')

const CUSTOMER_NOT_FOUND: ErrorEntry = {
  code: 'CRM_CUSTOMER_NOT_FOUND',
  when: 'Cliente inexistente no workspace',
}
const CUSTOMER_CONFLICT: ErrorEntry = {
  code: 'CRM_CUSTOMER_CONFLICT',
  when: 'O contato ou a empresa já é cliente do workspace',
}
const CONTRACT_NOT_FOUND: ErrorEntry = {
  code: 'CRM_CUSTOMER_CONTRACT_NOT_FOUND',
  when: 'Contrato inexistente neste cliente',
}

export const crmCustomerRoutes: RouteConfig[] = [
  {
    method: 'get',
    path: BASE,
    tags: TAGS,
    summary: 'Listar clientes',
    description: describe(
      `Empresas e pessoas com negócio ganho: número de negócios, total ganho, ticket médio, primeiro e último ganho, próxima renovação (contrato ativo), responsável e saúde (empresas). Filtros por período do ganho, valor, produto, funil, responsável, renovação e dias sem compra; ordenação e paginação no servidor. \`totals\` (clientes, receita, negócios, ticket médio) vale para todos os filtrados. ${ACCESS_NOTE}`,
      ACCESS,
    ),
    query: ListCrmCustomersSchema,
    responses: {
      200: { description: 'Página de clientes.', schema: CrmCustomersPageDTO },
    },
    errors: [...CRM_ERRORS, 'VALIDATION_ERROR'],
  },
  {
    method: 'get',
    path: `${BASE}/export`,
    tags: TAGS,
    summary: 'Exportar clientes (CSV)',
    description: describe(
      `CSV em UTF-8 com BOM dos clientes filtrados (até 50 mil linhas). Mesmos filtros da listagem, sem paginação. Auditado (dado pessoal). ${ACCESS_NOTE}`,
      ACCESS,
    ),
    query: CrmCustomerFiltersSchema,
    responses: {
      200: {
        description: 'Arquivo CSV (`Content-Disposition: attachment`).',
        envelope: false,
        contentType: 'text/csv',
        schema: { type: 'string' },
      },
    },
    errors: [...CRM_ERRORS, 'VALIDATION_ERROR'],
  },
  {
    method: 'get',
    path: `${BASE}/options`,
    tags: TAGS,
    summary: 'Opções dos filtros',
    description: describe('Funis e produtos dos filtros.', ACCESS),
    responses: {
      200: { description: 'Opções.', schema: CrmCustomerOptionsDTO },
    },
    errors: CRM_ERRORS,
  },

  // ─── Cliente armazenado ──────────────────────────────────────────────────
  {
    method: 'get',
    path: `${BASE}/records`,
    tags: TAGS,
    summary: 'Listar os clientes cadastrados',
    description: describe(
      'Clientes da aba Relacionamento > Clientes: contato e/ou empresa que virou cliente, com status, produtos contratados, MRR, valor total, próximo vencimento, responsável da carteira e desde quando é cliente. `counts` traz o total de ativos e inativos do workspace, sem filtro.',
      RECORD_VIEW,
    ),
    query: ListCrmCustomerRecordsSchema,
    responses: {
      200: {
        description: 'Clientes e contadores por status.',
        schema: CrmCustomerRecordListDTO,
      },
    },
    errors: [...CRM_ERRORS, 'VALIDATION_ERROR'],
  },
  {
    method: 'post',
    path: `${BASE}/records`,
    tags: TAGS,
    summary: 'Cadastrar um cliente',
    description: describe(
      'Marca um contato e/ou uma empresa existentes como cliente. O responsável padrão é o da conta da empresa.',
      crmAccess('companies', 'CREATE'),
    ),
    consent: true,
    body: { schema: CreateCrmCustomerSchema },
    responses: {
      201: { description: 'Cliente.', schema: CrmCustomerDetailDTO },
    },
    errors: [...CRM_ERRORS, CUSTOMER_CONFLICT, 'VALIDATION_ERROR'],
  },
  {
    method: 'post',
    path: `${BASE}/from-lead`,
    tags: TAGS,
    summary: 'Transformar um lead ganho em cliente',
    description: describe(
      'Idempotente. Acha ou cria o contato e a empresa do lead, registra o cliente uma vez e, com `opportunityId`, cria um contrato por item da oportunidade. O lead e seu histórico não mudam; o cliente guarda o vínculo em `sourceLeadId`. Um cliente inativo volta a ficar ativo. Responde `201` quando criou e `200` quando já existia.',
      crmAccess('companies', 'CREATE'),
    ),
    consent: true,
    body: { schema: CreateCrmCustomerFromLeadSchema },
    responses: {
      200: {
        description: 'O lead já era cliente.',
        schema: CrmCustomerFromLeadDTO,
      },
      201: { description: 'Cliente criado.', schema: CrmCustomerFromLeadDTO },
    },
    errors: [
      ...CRM_ERRORS,
      {
        code: 'CRM_LEAD_STAGE_TRANSITION_INVALID',
        when: 'O lead não foi fechado como ganho',
      },
      'VALIDATION_ERROR',
    ],
  },
  {
    method: 'get',
    path: `${BASE}/by-lead/{leadId}`,
    tags: TAGS,
    summary: 'Cliente de um lead',
    description: describe(
      'Devolve o cliente em que o lead virou (para o selo "Cliente" da página do lead) ou `null`.',
      RECORD_VIEW,
    ),
    params: { leadId: 'ID do lead.' },
    responses: {
      200: {
        description: 'Vínculo ou `null`.',
        schema: CrmCustomerLeadLinkDTO,
      },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'get',
    path: `${BASE}/{customerId}`,
    tags: TAGS,
    summary: 'Ver cliente',
    description: describe(
      'Cliente com os contratos e o lead de origem (somente leitura).',
      RECORD_VIEW,
    ),
    params: { customerId: CUSTOMER_ID },
    responses: {
      200: { description: 'Cliente.', schema: CrmCustomerDetailDTO },
    },
    errors: [...CRM_ERRORS, CUSTOMER_NOT_FOUND],
  },
  {
    method: 'patch',
    path: `${BASE}/{customerId}`,
    tags: TAGS,
    summary: 'Editar cliente',
    description: describe(
      'Muda o responsável da carteira e a data de início como cliente.',
      crmAccess('companies', 'EDIT'),
    ),
    consent: true,
    params: { customerId: CUSTOMER_ID },
    body: { schema: UpdateCrmCustomerSchema },
    responses: {
      200: { description: 'Cliente.', schema: CrmCustomerDetailDTO },
    },
    errors: [...CRM_ERRORS, CUSTOMER_NOT_FOUND, 'VALIDATION_ERROR'],
  },
  {
    method: 'delete',
    path: `${BASE}/{customerId}`,
    tags: TAGS,
    summary: 'Remover cliente',
    description: describe(
      'Apaga o cliente e seus contratos. O contato, a empresa e o lead de origem ficam.',
      crmAccess('companies', 'DELETE'),
    ),
    consent: true,
    params: { customerId: CUSTOMER_ID },
    responses: {
      200: {
        description: 'Removido.',
        schema: z.object({ deleted: z.literal(true) }),
      },
    },
    errors: [...CRM_ERRORS, CUSTOMER_NOT_FOUND],
  },
  {
    method: 'patch',
    path: `${BASE}/{customerId}/status`,
    tags: TAGS,
    summary: 'Ativar ou inativar o cliente',
    description: describe(
      'Troca manual de status. Inativar exige `reason`. Um status manual não é desfeito pelo worker diário; um contrato ativo novo reativa o cliente.',
      crmAccess('companies', 'EDIT'),
    ),
    consent: true,
    params: { customerId: CUSTOMER_ID },
    body: {
      schema: SetCrmCustomerStatusSchema,
      example: { status: 'INACTIVE', reason: 'Cancelou o plano' },
    },
    responses: {
      200: { description: 'Cliente.', schema: CrmCustomerDetailDTO },
    },
    errors: [...CRM_ERRORS, CUSTOMER_NOT_FOUND, 'VALIDATION_ERROR'],
  },
  {
    method: 'get',
    path: `${BASE}/{customerId}/contracts`,
    tags: TAGS,
    summary: 'Listar os contratos do cliente',
    description: describe('Produtos contratados pelo cliente.', RECORD_VIEW),
    params: { customerId: CUSTOMER_ID },
    responses: {
      200: {
        description: 'Contratos.',
        schema: z.array(CrmCustomerContractDTO),
      },
    },
    errors: [...CRM_ERRORS, CUSTOMER_NOT_FOUND],
  },
  {
    method: 'post',
    path: `${BASE}/{customerId}/contracts`,
    tags: TAGS,
    summary: 'Adicionar contrato ao cliente',
    description: describe(
      'Um contrato ativo reativa um cliente inativo.',
      crmAccess('companies', 'EDIT'),
    ),
    consent: true,
    params: { customerId: CUSTOMER_ID },
    body: {
      schema: CreateCrmCustomerContractSchema,
      example: {
        name: 'Internet 500MB',
        value: 120,
        billingType: 'MONTHLY',
        autoRenew: true,
      },
    },
    responses: {
      201: { description: 'Contrato.', schema: CrmCustomerContractDTO },
    },
    errors: [...CRM_ERRORS, CUSTOMER_NOT_FOUND, 'VALIDATION_ERROR'],
  },
  {
    method: 'patch',
    path: `${BASE}/{customerId}/contracts/{contractId}`,
    tags: TAGS,
    summary: 'Editar contrato do cliente',
    description: describe(
      'Cancelar, expirar, renovar ou ajustar valor e datas.',
      crmAccess('companies', 'EDIT'),
    ),
    consent: true,
    params: { customerId: CUSTOMER_ID, contractId: CONTRACT_ID },
    body: { schema: UpdateCrmCustomerContractSchema },
    responses: {
      200: { description: 'Contrato.', schema: CrmCustomerContractDTO },
    },
    errors: [
      ...CRM_ERRORS,
      CUSTOMER_NOT_FOUND,
      CONTRACT_NOT_FOUND,
      'VALIDATION_ERROR',
    ],
  },
  {
    method: 'delete',
    path: `${BASE}/{customerId}/contracts/{contractId}`,
    tags: TAGS,
    summary: 'Remover contrato do cliente',
    description: describe('Apaga o contrato.', crmAccess('companies', 'EDIT')),
    consent: true,
    params: { customerId: CUSTOMER_ID, contractId: CONTRACT_ID },
    responses: {
      200: {
        description: 'Removido.',
        schema: z.object({ deleted: z.literal(true) }),
      },
    },
    errors: [...CRM_ERRORS, CUSTOMER_NOT_FOUND, CONTRACT_NOT_FOUND],
  },
  {
    method: 'get',
    path: `${BASE}/{customerId}/opportunities`,
    tags: TAGS,
    summary: 'Listar oportunidades do cliente',
    description: describe(
      'Todas as oportunidades do cliente (novo negócio, upsell, cross-sell e renovação) com totais em aberto, ganho e perdido.',
      RECORD_VIEW,
    ),
    params: { customerId: CUSTOMER_ID },
    responses: {
      200: {
        description: 'Oportunidades e totais.',
        schema: CrmCustomerOpportunitiesDTO,
      },
    },
    errors: [...CRM_ERRORS, CUSTOMER_NOT_FOUND],
  },
  {
    method: 'post',
    path: `${BASE}/{customerId}/opportunities`,
    tags: TAGS,
    summary: 'Criar oportunidade para o cliente',
    description: describe(
      'Cria uma oportunidade de `kind` NEW_BUSINESS, UPSELL, CROSS_SELL ou RENEWAL já com empresa, contato e responsável da carteira do cliente. Com `productId` entra o item de linha com o preço da lista vigente. Uma RENEWAL liga ao contrato (`contractId`) e o coloca em negociação. Não bloqueia por duplicidade de outro tipo; repetir o mesmo tipo e produto em aberto devolve `CRM_OPPORTUNITY_DUPLICATE_PRODUCT`.',
      crmAccess('opportunities', 'CREATE'),
    ),
    params: { customerId: CUSTOMER_ID },
    body: { schema: CreateCrmCustomerOpportunitySchema },
    responses: {
      201: {
        description: 'Oportunidade criada.',
        schema: z.object({ id: z.string() }),
      },
    },
    errors: [
      ...CRM_ERRORS,
      CUSTOMER_NOT_FOUND,
      CONTRACT_NOT_FOUND,
      'VALIDATION_ERROR',
      {
        code: 'CRM_OPPORTUNITY_DUPLICATE_PRODUCT',
        when: 'Já há oportunidade aberta do mesmo tipo e produto para o cliente',
      },
    ],
  },
  {
    method: 'get',
    path: `${BASE}/{customerId}/recommendations`,
    tags: TAGS,
    summary: 'Sugestões de expansão do cliente',
    description: describe(
      'Produtos complementares e upgrades que o cliente ainda não contratou, pelas regras de CRM > Produtos e, na falta delas, por "quem comprou X também comprou Y". Exclui o que já está em negociação.',
      RECORD_VIEW,
    ),
    params: { customerId: CUSTOMER_ID },
    responses: {
      200: { description: 'Sugestões.', schema: CrmRecommendationsDTO },
    },
    errors: [...CRM_ERRORS, CUSTOMER_NOT_FOUND],
  },
  {
    method: 'get',
    path: `${BASE}/renewals`,
    tags: TAGS,
    summary: 'Painel de renovações',
    description: describe(
      'Contratos a renovar em faixas (vencidos, 0-30, 31-60, 61-90 dias), valor em risco e indicadores de taxa de renovação, valor renovado e churn no período.',
      RECORD_VIEW,
    ),
    query: ListCrmRenewalsSchema,
    responses: {
      200: {
        description: 'Linhas, faixas e KPIs.',
        schema: CrmRenewalBoardDTO,
      },
    },
    errors: [...CRM_ERRORS, 'VALIDATION_ERROR'],
  },
  {
    method: 'patch',
    path: `${BASE}/{customerId}/contracts/{contractId}/renewal`,
    tags: TAGS,
    summary: 'Atualizar a situação da renovação',
    description: describe(
      'Muda o status da renovação. NOT_RENEWED e CHURNED exigem `churnReason`. Marcar RENEWED estende a vigência pelo período de cobrança.',
      crmAccess('companies', 'EDIT'),
    ),
    consent: true,
    params: { customerId: CUSTOMER_ID, contractId: CONTRACT_ID },
    body: { schema: UpdateCrmRenewalStatusSchema },
    responses: {
      200: { description: 'Contrato.', schema: CrmCustomerContractDTO },
    },
    errors: [
      ...CRM_ERRORS,
      CUSTOMER_NOT_FOUND,
      CONTRACT_NOT_FOUND,
      'VALIDATION_ERROR',
    ],
  },
]
