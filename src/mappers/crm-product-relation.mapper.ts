import type { CrmProductRelationDTO } from '@/src/schemas/crm-product-relation.schema'
import type { CrmProductRelationRow } from '../repositories/crm-product-relation.repository'

export function toCrmProductRelationDTO(
  row: CrmProductRelationRow,
): CrmProductRelationDTO {
  return {
    id: row.id,
    productId: row.productId,
    relatedProductId: row.relatedProductId,
    relatedProductName: row.relatedProduct.name,
    relation: row.relation,
    minContractAgeDays: row.minContractAgeDays,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}
