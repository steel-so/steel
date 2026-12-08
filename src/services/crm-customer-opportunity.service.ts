import { auditMutation } from '@/lib/axiom/audit'
import { crmOpportunityDuplicateProduct, validationError } from '@/src/errors'
import { resolveBestPrice } from '@/src/lib/crm-customer-pricing'
import {
  pickRenewalContract,
  renewalDueAt,
} from '@/src/lib/crm-customer-renewals'
import { customerOpportunityName } from '@/src/lib/crm-opportunity-kind'
import { err, ok, type Result } from '@/src/lib/result'
import { toCrmCustomerOpportunitiesDTO } from '@/src/mappers/crm-customer-growth.mapper'
import { CrmCustomerGrowthRepository } from '@/src/repositories/crm-customer-growth.repository'
import { CrmCustomerRecordRepository as Records } from '@/src/repositories/crm-customer-record.repository'
import { CrmProductRepository } from '@/src/repositories/crm-product.repository'
import type {
  CreateCrmCustomerOpportunityDTO,
  CrmCustomerOpportunitiesDTO,
} from '@/src/schemas/crm-customer-growth.schema'
import type { CreateCrmOpportunityLinkedItemDTO } from '@/src/schemas/crm-opportunity.schema'
import type { CrmOpportunityDTO } from '@/types/crm-opportunity'
import { assertModuleMember } from './authz'
import { CrmOpportunityService } from './crm-opportunity.service'

/** Deals opened for existing customers (CRM > Clientes > Nova oportunidade). */
export const CrmCustomerOpportunityService = {
  async listForCustomer(
    actorId: string,
    workspaceId: string,
    customerId: string,
  ): Promise<Result<CrmCustomerOpportunitiesDTO>> {
    const allowed = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'VIEW',
    })
    if (!allowed.ok) return allowed
    const customer = await Records.findById(customerId, workspaceId)
    if (!customer.ok) return customer

    const rows = await CrmCustomerGrowthRepository.listOpportunities(
      workspaceId,
      customerId,
    )
    if (!rows.ok) return rows
    return ok(toCrmCustomerOpportunitiesDTO(rows.value))
  },

  /**
   * Opens a deal of the given kind for the customer, prefilled with its
   * company, contact and account owner (the portfolio rule), and with the
   * product as a line item at the price-list price. A renewal deal is tied to
   * the contract term it renews, one per contract and term.
   */
  async createForCustomer(
    actorId: string,
    workspaceId: string,
    customerId: string,
    dto: CreateCrmCustomerOpportunityDTO,
    now: Date = new Date(),
  ): Promise<Result<CrmOpportunityDTO>> {
    const allowed = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'CREATE',
    })
    if (!allowed.ok) return allowed
    const customer = await Records.findById(customerId, workspaceId)
    if (!customer.ok) return customer

    const customerName =
      customer.value.person?.name ?? customer.value.company?.name ?? 'Cliente'
    const ownerId =
      dto.ownerId ??
      customer.value.accountOwnerId ??
      customer.value.company?.accountOwnerId ??
      undefined

    let productId = dto.productId
    let renewal: { contractId: string; termEnd: Date; value: number } | null =
      null

    if (dto.kind === 'RENEWAL') {
      const contracts = await Records.listContracts(customerId, workspaceId)
      if (!contracts.ok) return contracts
      const candidates = contracts.value
        .filter((row) => row.status === 'ACTIVE' || row.status === 'EXPIRED')
        .map((row) => ({
          row,
          id: row.id,
          productId: row.productId,
          dueAt: renewalDueAt(row),
        }))
      const picked = dto.contractId
        ? (candidates.find((candidate) => candidate.id === dto.contractId) ??
          null)
        : pickRenewalContract(candidates, dto.productId)
      if (!picked?.dueAt) {
        return err(
          validationError('Este cliente não tem contrato para renovar'),
        )
      }
      const existing = await CrmCustomerGrowthRepository.findRenewalOpportunity(
        picked.id,
        picked.dueAt,
      )
      if (!existing.ok) return existing
      if (existing.value) {
        return err(
          crmOpportunityDuplicateProduct(
            'Este contrato já tem uma oportunidade de renovação para este vencimento',
          ),
        )
      }
      renewal = {
        contractId: picked.id,
        termEnd: picked.dueAt,
        value: Number(picked.row.value),
      }
      productId = picked.productId ?? dto.productId
    } else if (dto.kind !== 'NEW_BUSINESS' && !productId) {
      return err(validationError('Informe o produto da oportunidade'))
    }

    if (productId) {
      const open =
        await CrmCustomerGrowthRepository.findOpenByCustomerKindProduct(
          workspaceId,
          customerId,
          dto.kind,
          productId,
        )
      if (!open.ok) return open
      if (open.value) {
        return err(
          crmOpportunityDuplicateProduct(
            'Este cliente já tem uma oportunidade em aberto deste tipo para este produto',
          ),
        )
      }
    }

    let lineItems: CreateCrmOpportunityLinkedItemDTO[] | undefined
    let productName: string | null = null
    if (productId) {
      const product = await CrmProductRepository.findById(
        productId,
        workspaceId,
      )
      if (!product.ok) return product
      productName = product.value.name
      const entries = await CrmCustomerGrowthRepository.listPriceEntries(
        workspaceId,
        [productId],
      )
      if (!entries.ok) return entries
      const price = resolveBestPrice(
        {
          id: product.value.id,
          unitPrice: Number(product.value.unitPrice),
          currency: product.value.currency,
        },
        entries.value,
        now,
      )
      lineItems = [
        {
          productId,
          quantity: 1,
          discountPct: 0,
          unitPrice: dto.unitPrice ?? renewal?.value ?? price.unitPrice,
        },
      ]
    }

    const created = await CrmOpportunityService.create(actorId, workspaceId, {
      name:
        dto.name ??
        customerOpportunityName(dto.kind, customerName, productName),
      amount: dto.amount ?? (!lineItems && renewal ? renewal.value : undefined),
      closeDate: dto.closeDate,
      pipelineId: dto.pipelineId,
      stageId: dto.stageId,
      companyId: customer.value.companyId ?? undefined,
      pointOfContactId: customer.value.personId ?? undefined,
      ownerId,
      productId,
      lineItems,
      source: 'customer-growth',
      kind: dto.kind,
      customerId,
      renewalContractId: renewal?.contractId,
      renewalTermEnd: renewal?.termEnd,
    })
    if (!created.ok) return created

    if (renewal) {
      await Records.updateContract(renewal.contractId, {
        renewalStatus: 'IN_NEGOTIATION',
      })
    }

    auditMutation({
      entity: 'crm_customer_opportunity',
      action: 'create',
      actorId,
      targetId: created.value.id,
      meta: { workspaceId, customerId, kind: dto.kind, productId },
    })
    return created
  },
}
