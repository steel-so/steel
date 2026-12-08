import { auditMutation } from '@/lib/axiom/audit'
import { validationError } from '@/src/errors'
import {
  type PriceListEntry,
  resolveUnitPrice,
} from '@/src/lib/crm-price-resolution'
import { err, ok, type Result } from '@/src/lib/result'
import { toCrmPriceListDTO } from '@/src/mappers/crm-price-list.mapper'
import { CrmPriceListRepository } from '@/src/repositories/crm-price-list.repository'
import { CrmProductRepository } from '@/src/repositories/crm-product.repository'
import type {
  CreateCrmPriceListDTO,
  ReplaceCrmPriceListItemsDTO,
  UpdateCrmPriceListDTO,
} from '@/src/schemas/crm-price-list.schema'
import type {
  CrmPriceListDTO,
  CrmResolvedPriceDTO,
} from '@/types/crm-price-list'
import { assertModuleMember } from './authz'

async function assertAccess(
  actorId: string,
  workspaceId: string,
  action: 'VIEW' | 'CREATE' | 'EDIT' | 'DELETE',
) {
  return assertModuleMember(actorId, workspaceId, 'CRM', {
    resource: 'products',
    action,
  })
}

export const CrmPriceListService = {
  async list(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<CrmPriceListDTO[]>> {
    const access = await assertAccess(actorId, workspaceId, 'VIEW')
    if (!access.ok) return access

    const lists = await CrmPriceListRepository.listByWorkspace(workspaceId)
    if (!lists.ok) return lists
    return ok(lists.value.map(toCrmPriceListDTO))
  },

  async getById(
    actorId: string,
    workspaceId: string,
    priceListId: string,
  ): Promise<Result<CrmPriceListDTO>> {
    const access = await assertAccess(actorId, workspaceId, 'VIEW')
    if (!access.ok) return access

    const list = await CrmPriceListRepository.findById(priceListId, workspaceId)
    if (!list.ok) return list
    return ok(toCrmPriceListDTO(list.value))
  },

  async create(
    actorId: string,
    workspaceId: string,
    dto: CreateCrmPriceListDTO,
  ): Promise<Result<CrmPriceListDTO>> {
    const access = await assertAccess(actorId, workspaceId, 'CREATE')
    if (!access.ok) return access

    const created = await CrmPriceListRepository.create({
      workspaceId,
      createdById: actorId,
      ...dto,
    })
    if (!created.ok) return created

    auditMutation({
      entity: 'crm_price_list',
      action: 'create',
      actorId,
      targetId: created.value.id,
    })
    return ok(toCrmPriceListDTO(created.value))
  },

  async update(
    actorId: string,
    workspaceId: string,
    priceListId: string,
    dto: UpdateCrmPriceListDTO,
  ): Promise<Result<CrmPriceListDTO>> {
    const access = await assertAccess(actorId, workspaceId, 'EDIT')
    if (!access.ok) return access

    const existing = await CrmPriceListRepository.findById(
      priceListId,
      workspaceId,
    )
    if (!existing.ok) return existing

    const updated = await CrmPriceListRepository.update(priceListId, dto)
    if (!updated.ok) return updated

    auditMutation({
      entity: 'crm_price_list',
      action: 'update',
      actorId,
      targetId: priceListId,
      meta: { fields: Object.keys(dto) },
    })
    return ok(toCrmPriceListDTO(updated.value))
  },

  async remove(
    actorId: string,
    workspaceId: string,
    priceListId: string,
  ): Promise<Result<void>> {
    const access = await assertAccess(actorId, workspaceId, 'DELETE')
    if (!access.ok) return access

    const existing = await CrmPriceListRepository.findById(
      priceListId,
      workspaceId,
    )
    if (!existing.ok) return existing

    const removed = await CrmPriceListRepository.softDelete(priceListId)
    if (!removed.ok) return removed

    auditMutation({
      entity: 'crm_price_list',
      action: 'delete',
      actorId,
      targetId: priceListId,
    })
    return ok(undefined)
  },

  async replaceItems(
    actorId: string,
    workspaceId: string,
    priceListId: string,
    dto: ReplaceCrmPriceListItemsDTO,
  ): Promise<Result<CrmPriceListDTO>> {
    const access = await assertAccess(actorId, workspaceId, 'EDIT')
    if (!access.ok) return access

    const existing = await CrmPriceListRepository.findById(
      priceListId,
      workspaceId,
    )
    if (!existing.ok) return existing

    const products = await CrmProductRepository.listByWorkspace(workspaceId)
    if (!products.ok) return products
    const known = new Set(products.value.map((product) => product.id))
    if (dto.items.some((item) => !known.has(item.productId))) {
      return err(
        validationError('A tabela referencia um produto que não existe'),
      )
    }

    const replaced = await CrmPriceListRepository.replaceItems(
      priceListId,
      dto.items,
    )
    if (!replaced.ok) return replaced

    auditMutation({
      entity: 'crm_price_list',
      action: 'update',
      actorId,
      targetId: priceListId,
      meta: { items: dto.items.length },
    })
    return ok(toCrmPriceListDTO(replaced.value))
  },

  /**
   * Default unit price per product for the line item picker. Without a price
   * list (or when the product is not in it / out of validity) the catalog
   * price is returned; the line item stays free to override it manually.
   */
  async resolvePrices(
    actorId: string,
    workspaceId: string,
    input: { priceListId?: string; productIds: string[] },
    at: Date = new Date(),
  ): Promise<Result<CrmResolvedPriceDTO[]>> {
    const access = await assertAccess(actorId, workspaceId, 'VIEW')
    if (!access.ok) return access

    const products = await CrmProductRepository.listByWorkspace(workspaceId)
    if (!products.ok) return products
    const wanted = products.value.filter((product) =>
      input.productIds.includes(product.id),
    )

    const entries = new Map<string, PriceListEntry>()
    if (input.priceListId) {
      const list = await CrmPriceListRepository.findById(
        input.priceListId,
        workspaceId,
      )
      if (!list.ok) return list
      for (const item of list.value.items) {
        entries.set(item.productId, {
          priceListId: list.value.id,
          productId: item.productId,
          price: Number(item.price),
          currency: list.value.currency,
          validFrom: item.validFrom,
          validUntil: item.validUntil,
          listValidFrom: list.value.validFrom,
          listValidUntil: list.value.validUntil,
          listActive: list.value.active,
        })
      }
    }

    return ok(
      wanted.map((product) =>
        resolveUnitPrice(
          {
            id: product.id,
            unitPrice: Number(product.unitPrice),
            currency: product.currency,
          },
          entries.get(product.id),
          at,
        ),
      ),
    )
  },
}
