import {
  type ContractLike,
  contractDueAt,
  summarizeContracts,
} from '@/src/lib/crm-customer-rules'
import type {
  CrmCustomerContractDTO,
  CrmCustomerDetailDTO,
  CrmCustomerRecordDTO,
} from '@/src/schemas/crm-customer-record.schema'
import type {
  CrmCustomerContractRow,
  CrmCustomerDetailRow,
  CrmCustomerRow,
} from '../repositories/crm-customer-record.repository'

const iso = (date: Date | null) => (date ? date.toISOString() : null)

export function toContractLike(row: CrmCustomerContractRow): ContractLike {
  return {
    name: row.name,
    value: Number(row.value),
    billingType: row.billingType,
    status: row.status,
    endDate: row.endDate,
    renewalDate: row.renewalDate,
  }
}

export function toCrmCustomerContractDTO(
  row: CrmCustomerContractRow,
): CrmCustomerContractDTO {
  return {
    id: row.id,
    customerId: row.customerId,
    productId: row.productId,
    opportunityId: row.opportunityId,
    name: row.name,
    value: Number(row.value),
    billingType: row.billingType,
    startDate: row.startDate.toISOString(),
    endDate: iso(row.endDate),
    renewalDate: iso(row.renewalDate),
    dueAt: iso(contractDueAt(toContractLike(row))),
    status: row.status,
    autoRenew: row.autoRenew,
    renewalStatus: row.renewalStatus,
    churnReason: row.churnReason,
    renewalResolvedAt: iso(row.renewalResolvedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function toCrmCustomerRecordDTO(
  row: CrmCustomerRow,
  now: Date = new Date(),
): CrmCustomerRecordDTO {
  const summary = summarizeContracts(row.contracts.map(toContractLike), now)
  const ownerId = row.accountOwnerId ?? row.company?.accountOwnerId ?? null

  return {
    id: row.id,
    personId: row.personId,
    companyId: row.companyId,
    name: row.person?.name ?? row.company?.name ?? 'Cliente',
    email: row.person?.emails[0] ?? row.company?.emails[0] ?? null,
    phone: row.person?.phones[0] ?? row.company?.phones[0] ?? null,
    avatar: row.person?.avatar ?? null,
    companyName: row.company?.name ?? null,
    status: row.status,
    statusReason: row.statusReason,
    statusChangedAt: row.statusChangedAt.toISOString(),
    statusAuto: row.statusAuto,
    customerSince: row.customerSince.toISOString(),
    sourceLeadId: row.sourceLeadId,
    accountOwnerId: ownerId,
    accountOwnerName: row.accountOwner?.name ?? null,
    products: summary.products,
    activeContracts: summary.activeContracts,
    mrr: summary.mrr,
    totalValue: summary.totalValue,
    nextDueAt: iso(summary.nextDueAt),
    lastActivityAt: row.lastActivityAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function toCrmCustomerDetailDTO(
  row: CrmCustomerDetailRow,
  now: Date = new Date(),
): CrmCustomerDetailDTO {
  return {
    ...toCrmCustomerRecordDTO(row, now),
    contracts: row.contracts.map(toCrmCustomerContractDTO),
    sourceLead: row.sourceLead
      ? {
          id: row.sourceLead.id,
          name: row.sourceLead.name,
          stage: row.sourceLead.stage,
          closeResult: row.sourceLead.closeResult,
          closedAt: iso(row.sourceLead.closedAt),
        }
      : null,
  }
}
