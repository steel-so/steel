import { z } from 'zod'
import {
  CreateCrmPriceListSchema,
  ReplaceCrmPriceListItemsSchema,
  ResolveCrmPricesSchema,
  UpdateCrmPriceListSchema,
} from '@/src/schemas/crm-price-list.schema'
import type { RouteConfig } from '../../registry'
import {
  CrmPriceListDTO,
  CrmResolvedPriceDTO,
} from '../../schemas/crm/price-lists'
import { CRM_ERRORS, crmAccess, describe, notFoundError } from './shared'

/**
 * CRM · Tabelas de preço: preço por produto com validade, usado como preço
 * padrão ao vincular produtos e serviços a uma oportunidade.
 */

const TAGS: RouteConfig['tags'] = ['CRM · Produtos']
const BASE = '/workspaces/{id}/crm/price-lists'
const ITEM = `${BASE}/{priceListId}`
const PRICE_LIST_ID = { priceListId: 'ID da tabela de preço.' }
const NOT_FOUND = notFoundError(
  'CrmPriceList',
  'Tabela inexistente no workspace',
)

export const crmPriceListRoutes: RouteConfig[] = [
  {
    method: 'get',
    path: BASE,
    tags: TAGS,
    summary: 'Listar tabelas de preço',
    description: describe(
      'Tabelas do workspace, com os itens de cada uma.',
      crmAccess('products', 'VIEW'),
    ),
    responses: {
      200: {
        description: 'Tabelas.',
        schema: z.array(CrmPriceListDTO),
      },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'post',
    path: BASE,
    tags: TAGS,
    summary: 'Criar uma tabela de preço',
    description: describe(
      'Cria a tabela sem itens; envie os preços em `PUT .../items`. A moeda padrão é `BRL`.',
      crmAccess('products', 'CREATE'),
    ),
    consent: true,
    body: {
      schema: CreateCrmPriceListSchema,
      example: { name: 'Tabela 2027', currency: 'BRL', active: true },
    },
    responses: {
      201: { description: 'Tabela criada.', schema: CrmPriceListDTO },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'get',
    path: `${BASE}/resolve`,
    tags: TAGS,
    summary: 'Resolver o preço de produtos',
    description: describe(
      'Devolve o preço unitário padrão de cada produto de `productIds` (separados por vírgula, até 100). Sem `priceListId`, ou quando o produto não está na tabela ou está fora da validade, vale o preço do catálogo; a linha da oportunidade continua livre para sobrescrever.',
      crmAccess('products', 'VIEW'),
    ),
    query: ResolveCrmPricesSchema,
    responses: {
      200: {
        description: 'Um preço por produto.',
        schema: z.array(CrmResolvedPriceDTO),
      },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'get',
    path: ITEM,
    tags: TAGS,
    summary: 'Detalhar uma tabela de preço',
    description: describe(
      'A tabela com todos os itens.',
      crmAccess('products', 'VIEW'),
    ),
    params: PRICE_LIST_ID,
    responses: {
      200: { description: 'Tabela.', schema: CrmPriceListDTO },
    },
    errors: [...CRM_ERRORS, NOT_FOUND],
  },
  {
    method: 'patch',
    path: ITEM,
    tags: TAGS,
    summary: 'Alterar uma tabela de preço',
    description: describe(
      'Nome, moeda, situação e validade. `validFrom` e `validUntil` aceitam `null` para limpar.',
      crmAccess('products', 'EDIT'),
    ),
    consent: true,
    params: PRICE_LIST_ID,
    body: {
      schema: UpdateCrmPriceListSchema,
      example: { active: false },
    },
    responses: {
      200: { description: 'Tabela atualizada.', schema: CrmPriceListDTO },
    },
    errors: [...CRM_ERRORS, NOT_FOUND],
  },
  {
    method: 'delete',
    path: ITEM,
    tags: TAGS,
    summary: 'Excluir uma tabela de preço',
    description: describe(
      'Remove a tabela e os itens dela.',
      crmAccess('products', 'DELETE'),
    ),
    consent: true,
    params: PRICE_LIST_ID,
    responses: {
      200: { description: 'Tabela excluída.', schema: null },
    },
    errors: [...CRM_ERRORS, NOT_FOUND],
  },
  {
    method: 'put',
    path: `${ITEM}/items`,
    tags: TAGS,
    summary: 'Substituir os itens da tabela',
    description: describe(
      'Troca o conjunto inteiro de preços (até 500 itens, um por produto). Um produto que não existe responde `422 VALIDATION_ERROR`.',
      crmAccess('products', 'EDIT'),
    ),
    consent: true,
    params: PRICE_LIST_ID,
    body: {
      schema: ReplaceCrmPriceListItemsSchema,
      example: { items: [{ productId: 'prd_123', price: 199.9 }] },
    },
    responses: {
      200: {
        description: 'Tabela com os novos itens.',
        schema: CrmPriceListDTO,
      },
    },
    errors: [...CRM_ERRORS, NOT_FOUND],
  },
]
