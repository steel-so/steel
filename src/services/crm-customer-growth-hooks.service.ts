import type { CrmOpportunity } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import {
  extendContractTerm,
  isRenewalOpen,
  renewalDueAt,
} from '@/src/lib/crm-customer-renewals'
import { contractsFromLineItems } from '@/src/lib/crm-customer-rules'
import { crmOpportunityLossReasonLabel } from '@/src/lib/crm-opportunity-loss-reason'
import { ok, type Result } from '@/src/lib/result'
import { CrmCustomerRecordRepository as Repo } from '@/src/repositories/crm-customer-record.repository'

export interface OpportunityStageChange {
  workspaceId: string
  before: CrmOpportunity
  after: CrmOpportunity
  won: boolean
  lost: boolean
  actorId: string | null
}

/**
 * A customer that showed activity comes back from inactive (by the worker's
 * hand) or just has its last activity touched.
 */
async function registerActivity(
  customer: { id: string; status: 'ACTIVE' | 'INACTIVE' },
  reason: string,
): Promise<void> {
  if (customer.status === 'INACTIVE') {
    await Repo.setStatus(customer.id, {
      status: 'ACTIVE',
      statusReason: reason,
      statusAuto: true,
    })
    return
  }
  await Repo.touch(customer.id)
}

/** A won upsell, cross-sell or new deal for a customer: one contract per line item. */
async function addContractsFromDeal(
  workspaceId: string,
  customerId: string,
  deal: CrmOpportunity,
  now: Date,
): Promise<Result<number>> {
  const lineItems = await Repo.listOpportunityLineItems(workspaceId, deal.id)
  if (!lineItems.ok) return lineItems
  if (!lineItems.value) return ok(0)

  const startDate = deal.wonAt ?? now
  const contracts = contractsFromLineItems(lineItems.value.items, startDate)
  return Repo.createContractsFromLineItems(
    contracts.map((contract) => ({
      ...contract,
      workspaceId,
      customerId,
      opportunityId: deal.id,
    })),
  )
}

/**
 * A won renewal extends the contract it renews by one billing period and
 * marks the renewal as done. A deal already counted (the contract is past the
 * term the deal was opened for) is not extended twice.
 */
async function extendRenewedContract(
  workspaceId: string,
  customerId: string,
  deal: CrmOpportunity,
  now: Date,
): Promise<Result<boolean>> {
  if (!deal.renewalContractId) return ok(false)

  const contract = await Repo.findContract(
    deal.renewalContractId,
    customerId,
    workspaceId,
  )
  if (!contract.ok) return contract

  const due = renewalDueAt(contract.value)
  if (
    deal.renewalTermEnd &&
    due &&
    due.getTime() > deal.renewalTermEnd.getTime()
  ) {
    return ok(false)
  }

  const next = extendContractTerm(contract.value, now)
  if (!next) return ok(false)

  const lineItems = await Repo.listOpportunityLineItems(workspaceId, deal.id)
  const renewedItem =
    lineItems.ok && lineItems.value && contract.value.productId
      ? lineItems.value.items.find(
          (item) => item.productId === contract.value.productId,
        )
      : undefined

  const updated = await Repo.updateContract(contract.value.id, {
    endDate: next.endDate,
    renewalDate: next.renewalDate,
    status: 'ACTIVE',
    renewalStatus: 'RENEWED',
    renewalResolvedAt: now,
    churnReason: null,
    ...(renewedItem ? { value: renewedItem.total } : {}),
  })
  if (!updated.ok) return updated
  return ok(true)
}

/** A lost renewal closes the contract's renewal as not renewed. */
async function markNotRenewed(
  workspaceId: string,
  customerId: string,
  deal: CrmOpportunity,
  now: Date,
): Promise<Result<boolean>> {
  if (!deal.renewalContractId) return ok(false)
  const contract = await Repo.findContract(
    deal.renewalContractId,
    customerId,
    workspaceId,
  )
  if (!contract.ok) return contract
  if (!isRenewalOpen(contract.value.renewalStatus)) return ok(false)

  const reason = [
    crmOpportunityLossReasonLabel(deal.lossReason),
    deal.lossDetail,
  ]
    .filter(Boolean)
    .join(': ')
  const updated = await Repo.updateContract(contract.value.id, {
    renewalStatus: 'NOT_RENEWED',
    churnReason: reason || 'Renovação perdida',
    renewalResolvedAt: now,
  })
  if (!updated.ok) return updated
  return ok(true)
}

async function apply(
  input: OpportunityStageChange,
  now: Date,
): Promise<Result<void>> {
  const { workspaceId, before, after } = input
  if (!after.customerId) return ok(undefined)

  const wonNow = input.won && !before.wonAt
  const lostNow = input.lost && !before.lossReason && after.kind === 'RENEWAL'
  if (!wonNow && !lostNow) return ok(undefined)

  const customer = await Repo.findById(after.customerId, workspaceId)
  if (!customer.ok) return customer

  if (lostNow) {
    const done = await markNotRenewed(
      workspaceId,
      customer.value.id,
      after,
      now,
    )
    if (!done.ok) return done
    if (done.value) {
      auditMutation({
        entity: 'crm_customer_contract',
        action: 'update',
        actorId: input.actorId,
        targetId: after.renewalContractId ?? undefined,
        meta: { workspaceId, renewal: 'NOT_RENEWED', opportunityId: after.id },
      })
    }
    return ok(undefined)
  }

  if (after.kind === 'RENEWAL') {
    const extended = await extendRenewedContract(
      workspaceId,
      customer.value.id,
      after,
      now,
    )
    if (!extended.ok) return extended
    if (extended.value) {
      auditMutation({
        entity: 'crm_customer_contract',
        action: 'update',
        actorId: input.actorId,
        targetId: after.renewalContractId ?? undefined,
        meta: { workspaceId, renewal: 'RENEWED', opportunityId: after.id },
      })
    }
  } else {
    const created = await addContractsFromDeal(
      workspaceId,
      customer.value.id,
      after,
      now,
    )
    if (!created.ok) return created
    if (created.value > 0) {
      auditMutation({
        entity: 'crm_customer_contract',
        action: 'create',
        actorId: input.actorId,
        meta: {
          workspaceId,
          customerId: customer.value.id,
          opportunityId: after.id,
          contracts: created.value,
        },
      })
    }
  }

  await registerActivity(customer.value, 'Novo negócio ganho')
  return ok(undefined)
}

/**
 * Stage-change hooks of the opportunity service for deals that belong to a
 * customer. They never fail the stage change: a problem is logged and the
 * contracts can be fixed by hand on the customer page.
 */
export const CrmCustomerGrowthHooks = {
  /**
   * A deal tied to a customer (and a renewal tied to a contract of that
   * customer) must point at records of the same workspace.
   */
  async validateLink(
    workspaceId: string,
    link: { customerId?: string; renewalContractId?: string },
  ): Promise<Result<void>> {
    if (!link.customerId) return ok(undefined)
    const customer = await Repo.findById(link.customerId, workspaceId)
    if (!customer.ok) return customer
    if (link.renewalContractId) {
      const contract = await Repo.findContract(
        link.renewalContractId,
        link.customerId,
        workspaceId,
      )
      if (!contract.ok) return contract
    }
    return ok(undefined)
  },

  async onOpportunityStageChange(
    input: OpportunityStageChange,
    now: Date = new Date(),
  ): Promise<void> {
    try {
      const done = await apply(input, now)
      if (!done.ok) {
        logger.warn('crm.customer_growth.hook_failed', {
          workspaceId: input.workspaceId,
          opportunityId: input.after.id,
          code: done.error.code,
        })
      }
    } catch (error) {
      logger.error('crm.customer_growth.hook_threw', {
        workspaceId: input.workspaceId,
        opportunityId: input.after.id,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  },
}
