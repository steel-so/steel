import { auditMutation } from '@/lib/axiom/audit'
import { validationError } from '@/src/errors'
import { err, ok, type Result } from '@/src/lib/result'
import { toCrmProductRelationDTO } from '@/src/mappers/crm-product-relation.mapper'
import { CrmProductRepository } from '@/src/repositories/crm-product.repository'
import { CrmProductRelationRepository } from '@/src/repositories/crm-product-relation.repository'
import type {
  CreateCrmProductRelationDTO,
  CrmProductRelationDTO,
  UpdateCrmProductRelationDTO,
} from '@/src/schemas/crm-product-relation.schema'
import { assertModuleMember } from './authz'

type Action = 'VIEW' | 'CREATE' | 'EDIT' | 'DELETE'

const access = (actorId: string, workspaceId: string, action: Action) =>
  assertModuleMember(actorId, workspaceId, 'CRM', {
    resource: 'products',
    action,
  })

/** Manager-defined product relations (CRM > Produtos). */
export const CrmProductRelationService = {
  async list(
    actorId: string,
    workspaceId: string,
    productId: string,
  ): Promise<Result<CrmProductRelationDTO[]>> {
    const allowed = await access(actorId, workspaceId, 'VIEW')
    if (!allowed.ok) return allowed
    const product = await CrmProductRepository.findById(productId, workspaceId)
    if (!product.ok) return product

    const rows = await CrmProductRelationRepository.listByProduct(
      workspaceId,
      productId,
    )
    if (!rows.ok) return rows
    return ok(rows.value.map(toCrmProductRelationDTO))
  },

  async create(
    actorId: string,
    workspaceId: string,
    productId: string,
    dto: CreateCrmProductRelationDTO,
  ): Promise<Result<CrmProductRelationDTO>> {
    const allowed = await access(actorId, workspaceId, 'EDIT')
    if (!allowed.ok) return allowed
    if (dto.relatedProductId === productId) {
      return err(
        validationError('Um produto não pode se relacionar a si mesmo'),
      )
    }
    const product = await CrmProductRepository.findById(productId, workspaceId)
    if (!product.ok) return product
    const related = await CrmProductRepository.findById(
      dto.relatedProductId,
      workspaceId,
    )
    if (!related.ok) return related

    const created = await CrmProductRelationRepository.create({
      workspaceId,
      productId,
      relatedProductId: dto.relatedProductId,
      relation: dto.relation,
      minContractAgeDays: dto.minContractAgeDays ?? null,
      note: dto.note ?? null,
      createdById: actorId,
    })
    if (!created.ok) {
      auditMutation({
        entity: 'crm_product_relation',
        action: 'create',
        actorId,
        outcome: 'failure',
        reason: created.error.code,
      })
      return created
    }

    auditMutation({
      entity: 'crm_product_relation',
      action: 'create',
      actorId,
      targetId: created.value.id,
      meta: { workspaceId, productId, relation: dto.relation },
    })
    return ok(toCrmProductRelationDTO(created.value))
  },

  async update(
    actorId: string,
    workspaceId: string,
    productId: string,
    relationId: string,
    dto: UpdateCrmProductRelationDTO,
  ): Promise<Result<CrmProductRelationDTO>> {
    const allowed = await access(actorId, workspaceId, 'EDIT')
    if (!allowed.ok) return allowed
    const current = await CrmProductRelationRepository.findById(
      relationId,
      workspaceId,
      productId,
    )
    if (!current.ok) return current

    const updated = await CrmProductRelationRepository.update(relationId, dto)
    if (!updated.ok) return updated

    auditMutation({
      entity: 'crm_product_relation',
      action: 'update',
      actorId,
      targetId: relationId,
      meta: { workspaceId, productId, fields: Object.keys(dto) },
    })
    return ok(toCrmProductRelationDTO(updated.value))
  },

  async remove(
    actorId: string,
    workspaceId: string,
    productId: string,
    relationId: string,
  ): Promise<Result<void>> {
    const allowed = await access(actorId, workspaceId, 'DELETE')
    if (!allowed.ok) return allowed
    const current = await CrmProductRelationRepository.findById(
      relationId,
      workspaceId,
      productId,
    )
    if (!current.ok) return current

    const removed = await CrmProductRelationRepository.remove(relationId)
    if (!removed.ok) return removed

    auditMutation({
      entity: 'crm_product_relation',
      action: 'delete',
      actorId,
      targetId: relationId,
      meta: { workspaceId, productId },
    })
    return ok(undefined)
  },
}
