import { resolveBestPrice } from '@/src/lib/crm-customer-pricing'
import {
  type CatalogEntry,
  computeCoOccurrence,
  rankRecommendations,
} from '@/src/lib/crm-customer-recommendations'
import { ok, type Result } from '@/src/lib/result'
import { CrmCustomerGrowthRepository } from '@/src/repositories/crm-customer-growth.repository'
import { CrmCustomerRecordRepository } from '@/src/repositories/crm-customer-record.repository'
import { CrmProductRepository } from '@/src/repositories/crm-product.repository'
import { CrmProductRelationRepository } from '@/src/repositories/crm-product-relation.repository'
import type { CrmRecommendationDTO } from '@/src/schemas/crm-customer-growth.schema'
import { assertModuleMember } from './authz'

/**
 * Expansion suggestions of one customer: the manager's product relations and
 * the "customers who bought X also bought Y" fallback, minus what the
 * customer already has or is negotiating.
 */
export const CrmCustomerRecommendationService = {
  async listForCustomer(
    actorId: string,
    workspaceId: string,
    customerId: string,
    now: Date = new Date(),
  ): Promise<Result<CrmRecommendationDTO[]>> {
    const allowed = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'companies',
      action: 'VIEW',
    })
    if (!allowed.ok) return allowed

    const customer = await CrmCustomerRecordRepository.findById(
      customerId,
      workspaceId,
    )
    if (!customer.ok) return customer

    const [holdings, relations, pairs, negotiating, products] =
      await Promise.all([
        CrmCustomerGrowthRepository.listHoldings(workspaceId, customerId),
        CrmProductRelationRepository.listByWorkspace(workspaceId),
        CrmCustomerGrowthRepository.listPurchasePairs(workspaceId),
        CrmCustomerGrowthRepository.listNegotiatingProductIds(workspaceId, {
          id: customer.value.id,
          companyId: customer.value.companyId,
          personId: customer.value.personId,
        }),
        CrmProductRepository.listByWorkspace(workspaceId),
      ])
    if (!holdings.ok) return holdings
    if (!relations.ok) return relations
    if (!pairs.ok) return pairs
    if (!negotiating.ok) return negotiating
    if (!products.ok) return products

    const live = holdings.value.filter(
      (holding) =>
        !holding.endDate || holding.endDate.getTime() >= now.getTime(),
    )
    const catalog = new Map<string, CatalogEntry>(
      products.value.map((product) => [
        product.id,
        { id: product.id, name: product.name, active: product.active },
      ]),
    )
    const { coOccurrence, buyerCounts } = computeCoOccurrence(pairs.value)

    const ranked = rankRecommendations({
      holdings: live,
      rules: relations.value.map((row) => ({
        productId: row.productId,
        relatedProductId: row.relatedProductId,
        relation: row.relation,
        minContractAgeDays: row.minContractAgeDays,
        note: row.note,
      })),
      coOccurrence,
      buyerCounts,
      negotiatingProductIds: negotiating.value,
      catalog,
      now,
    })
    if (ranked.length === 0) return ok([])

    const entries = await CrmCustomerGrowthRepository.listPriceEntries(
      workspaceId,
      ranked.map((item) => item.productId),
    )
    if (!entries.ok) return entries

    const productById = new Map(products.value.map((p) => [p.id, p]))
    return ok(
      ranked.flatMap((item) => {
        const product = productById.get(item.productId)
        if (!product) return []
        const price = resolveBestPrice(
          {
            id: product.id,
            unitPrice: Number(product.unitPrice),
            currency: product.currency,
          },
          entries.value,
          now,
        )
        return [
          {
            productId: item.productId,
            name: item.name,
            relation: item.relation,
            kind: item.kind,
            source: item.source,
            basedOnProductId: item.basedOnProductId,
            reason: item.reason,
            note: item.note,
            unitPrice: price.unitPrice,
            billingType: product.billingType,
            priceSource: price.source,
          },
        ]
      }),
    )
  },
}
