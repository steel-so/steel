import { z } from 'zod'
import {
  CreateCrmProductSchema,
  ReorderCrmProductsSchema,
  UpdateCrmProductSchema,
} from '@/src/schemas/crm-product.schema'
import {
  CreateCrmProductRelationSchema,
  UpdateCrmProductRelationSchema,
} from '@/src/schemas/crm-product-relation.schema'
import type { RouteConfig } from '../../registry'
import {
  CrmProductDTO,
  CrmProductRelationDTO,
} from '../../schemas/crm/products'
import { CRM_ERRORS, crmAccess, describe, notFoundError } from './shared'

const TAG = ['CRM · Produtos'] as const
const PRODUCT_PARAM = { productId: 'ID do produto.' }
const PRODUCT_NOT_FOUND = notFoundError(
  'CrmProduct',
  'Produto inexistente, excluído ou de outro workspace',
)
const SKU_CONFLICT = {
  code: 'CRM_PRODUCT_CONFLICT',
  when: 'Já existe um produto com o mesmo SKU no workspace',
} as const

const RELATION_PARAMS = {
  productId: 'ID do produto de origem.',
  relationId: 'ID da relação.',
}
const RELATION_NOT_FOUND = {
  code: 'CRM_PRODUCT_RELATION_NOT_FOUND',
  when: 'Relação inexistente neste produto',
} as const
const RELATION_CONFLICT = {
  code: 'CRM_PRODUCT_RELATION_CONFLICT',
  when: 'O par de produtos já tem uma relação deste tipo',
} as const

const REORDER_TEXT =
  '`orderedIds` define a nova ordem: cada produto recebe `position` igual ao seu índice. IDs de outro workspace fazem a transação falhar (`500 DATABASE_ERROR`).'

/** CRM · Produtos — `products/**`. */
export const crmProductsRoutes: RouteConfig[] = [
  {
    method: 'get',
    path: '/workspaces/{id}/crm/products',
    tags: [...TAG],
    summary: 'Listar produtos',
    description: describe(
      'Catálogo de produtos do workspace, na ordem definida pelo usuário (`position`). Excluídos não aparecem.',
      crmAccess('products', 'VIEW'),
    ),
    query: {
      type: 'object',
      properties: {
        active: {
          type: 'string',
          enum: ['true', 'false'],
          description:
            '`true` lista só os ativos, `false` só os inativos; omitido lista todos.',
        },
        kind: {
          type: 'string',
          enum: ['PRODUCT', 'SERVICE', 'PLAN'],
          description:
            'Filtra por tipo: `PRODUCT` (produtos) ou `SERVICE` (serviços); omitido lista ambos.',
        },
      },
    },
    responses: {
      200: { description: 'Produtos.', schema: z.array(CrmProductDTO) },
    },
    errors: CRM_ERRORS,
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/products',
    tags: [...TAG],
    summary: 'Criar produto',
    description: describe(
      'O produto entra no fim da lista. Padrões: `unitPrice` 0, `currency` `BRL`, `billingType` `ONE_TIME`, `kind` `PRODUCT` (ou `SERVICE`), `active` true.',
      crmAccess('products', 'CREATE'),
    ),
    consent: true,
    body: CreateCrmProductSchema,
    responses: {
      201: { description: 'Produto criado.', schema: CrmProductDTO },
    },
    errors: [...CRM_ERRORS, SKU_CONFLICT],
  },
  {
    method: 'patch',
    path: '/workspaces/{id}/crm/products/reorder',
    tags: [...TAG],
    summary: 'Reordenar produtos',
    description: describe(REORDER_TEXT, crmAccess('products', 'EDIT')),
    consent: true,
    body: ReorderCrmProductsSchema,
    responses: { 200: { description: 'Ordem salva.', schema: null } },
    errors: CRM_ERRORS,
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/products/{productId}',
    tags: [...TAG],
    summary: 'Detalhe do produto',
    description: crmAccess('products', 'VIEW'),
    params: PRODUCT_PARAM,
    responses: { 200: { description: 'Produto.', schema: CrmProductDTO } },
    errors: [...CRM_ERRORS, PRODUCT_NOT_FOUND],
  },
  {
    method: 'patch',
    path: '/workspaces/{id}/crm/products/{productId}',
    tags: [...TAG],
    summary: 'Atualizar produto',
    description: describe(
      'Atualização parcial. `sku` e `description` aceitam `null` (ou `""`) para limpar o valor. Itens de linha já criados em oportunidades não mudam (guardam um snapshot do produto).',
      crmAccess('products', 'EDIT'),
    ),
    consent: true,
    params: PRODUCT_PARAM,
    body: UpdateCrmProductSchema,
    responses: {
      200: { description: 'Produto atualizado.', schema: CrmProductDTO },
    },
    errors: [...CRM_ERRORS, PRODUCT_NOT_FOUND, SKU_CONFLICT],
  },
  {
    method: 'delete',
    path: '/workspaces/{id}/crm/products/{productId}',
    tags: [...TAG],
    summary: 'Excluir produto',
    description: describe(
      'Exclusão lógica (soft delete): o produto some do catálogo, mas os itens de linha que o referenciam continuam intactos.',
      crmAccess('products', 'DELETE'),
    ),
    consent: true,
    params: PRODUCT_PARAM,
    responses: { 200: { description: 'Produto excluído.', schema: null } },
    errors: [...CRM_ERRORS, PRODUCT_NOT_FOUND],
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/products/{productId}/relations',
    tags: [...TAG],
    summary: 'Listar relações do produto',
    description: describe(
      'Complementos, upgrades e vendas cruzadas definidos para o produto; alimentam as sugestões de expansão na página do cliente.',
      crmAccess('products', 'VIEW'),
    ),
    params: PRODUCT_PARAM,
    responses: {
      200: {
        description: 'Relações.',
        schema: z.array(CrmProductRelationDTO),
      },
    },
    errors: [...CRM_ERRORS, PRODUCT_NOT_FOUND],
  },
  {
    method: 'post',
    path: '/workspaces/{id}/crm/products/{productId}/relations',
    tags: [...TAG],
    summary: 'Criar relação entre produtos',
    description: describe(
      '`relation` é COMPLEMENT, UPGRADE ou CROSS_SELL; `minContractAgeDays` opcional adia a sugestão até o contrato ter essa idade.',
      crmAccess('products', 'EDIT'),
    ),
    consent: true,
    params: PRODUCT_PARAM,
    body: CreateCrmProductRelationSchema,
    responses: {
      201: { description: 'Relação criada.', schema: CrmProductRelationDTO },
    },
    errors: [
      ...CRM_ERRORS,
      PRODUCT_NOT_FOUND,
      RELATION_CONFLICT,
      'VALIDATION_ERROR',
    ],
  },
  {
    method: 'patch',
    path: '/workspaces/{id}/crm/products/{productId}/relations/{relationId}',
    tags: [...TAG],
    summary: 'Editar relação entre produtos',
    description: describe(
      'Altera o tipo, o tempo mínimo de contrato ou a observação.',
      crmAccess('products', 'EDIT'),
    ),
    consent: true,
    params: RELATION_PARAMS,
    body: UpdateCrmProductRelationSchema,
    responses: {
      200: {
        description: 'Relação atualizada.',
        schema: CrmProductRelationDTO,
      },
    },
    errors: [
      ...CRM_ERRORS,
      RELATION_NOT_FOUND,
      RELATION_CONFLICT,
      'VALIDATION_ERROR',
    ],
  },
  {
    method: 'delete',
    path: '/workspaces/{id}/crm/products/{productId}/relations/{relationId}',
    tags: [...TAG],
    summary: 'Excluir relação entre produtos',
    description: describe('Remove a relação.', crmAccess('products', 'EDIT')),
    consent: true,
    params: RELATION_PARAMS,
    responses: {
      200: {
        description: 'Removida.',
        schema: z.object({ deleted: z.literal(true) }),
      },
    },
    errors: [...CRM_ERRORS, RELATION_NOT_FOUND],
  },
]
