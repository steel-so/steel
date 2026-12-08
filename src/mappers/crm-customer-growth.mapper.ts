import {
  daysUntil,
  renewalBucket,
  renewalDueAt,
} from '@/src/lib/crm-customer-renewals'
import type {
  CrmCustomerOpportunitiesDTO,
  CrmCustomerOpportunityDTO,
  CrmRenewalRowDTO,
} from '@/src/schemas/crm-customer-growth.schema'
import type {
  CrmCustomerOpportunityRow,
  CrmRenewalContractRow,
} from '../repositories/crm-customer-growth.repository'

const round2 = (value: number) => Math.round(value * 100) / 100

export function toCrmCustomerOpportunityDTO(
  row: CrmCustomerOpportunityRow,
): CrmCustomerOpportunityDTO {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    amount: row.amount === null ? null : Number(row.amount),
    productId: row.productId,
    productName: row.product?.name ?? null,
    stageId: row.stageId,
    stageName: row.stage.name,
    stageCategory: row.stage.category,
    ownerId: row.ownerId,
    ownerName: row.owner?.name ?? null,
    closeDate: row.closeDate ? row.closeDate.toISOString() : null,
    wonAt: row.wonAt ? row.wonAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  }
}

/** The deals of a customer and what they are worth, open, won and lost. */
export function toCrmCustomerOpportunitiesDTO(
  rows: CrmCustomerOpportunityRow[],
): CrmCustomerOpportunitiesDTO {
  const items = rows.map(toCrmCustomerOpportunityDTO)
  const sum = (category: CrmCustomerOpportunityDTO['stageCategory']) =>
    round2(
      items
        .filter((item) => item.stageCategory === category)
        .reduce((total, item) => total + (item.amount ?? 0), 0),
    )
  return {
    items,
    totals: {
      count: items.length,
      openValue: sum('OPEN'),
      wonValue: sum('WON'),
      lostValue: sum('LOST'),
    },
  }
}

/** Owner of a customer: its own account owner, else its company's. */
export function renewalOwner(row: CrmRenewalContractRow): {
  id: string | null
  name: string | null
} {
  const customer = row.customer
  return {
    id: customer.accountOwnerId ?? customer.company?.accountOwnerId ?? null,
    name:
      customer.accountOwner?.name ??
      customer.company?.accountOwner?.name ??
      null,
  }
}

export function renewalCustomerName(row: CrmRenewalContractRow): string {
  return (
    row.customer.person?.name ?? row.customer.company?.name ?? 'Cliente'
  )
}

/** One row of the renewals board; `null` when the contract has no due date. */
export function toCrmRenewalRowDTO(
  row: CrmRenewalContractRow,
  now: Date,
): CrmRenewalRowDTO | null {
  const due = renewalDueAt(row)
  if (!due) return null
  const days = daysUntil(due, now)
  const owner = renewalOwner(row)
  return {
    contractId: row.id,
    customerId: row.customerId,
    customerName: renewalCustomerName(row),
    contractName: row.name,
    productId: row.productId,
    value: Number(row.value),
    billingType: row.billingType,
    dueAt: due.toISOString(),
    daysUntilDue: days,
    bucket: renewalBucket(days),
    autoRenew: row.autoRenew,
    contractStatus: row.status,
    renewalStatus: row.renewalStatus,
    churnReason: row.churnReason,
    ownerId: owner.id,
    ownerName: owner.name,
    opportunityId: row.renewalOpportunities[0]?.id ?? null,
  }
}
