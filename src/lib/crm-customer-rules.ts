import type {
  CrmCustomerBillingType,
  CrmCustomerContractStatus,
} from '@/src/schemas/crm-customer-record.schema'

const DAY_MS = 86_400_000

export interface ContractLike {
  name: string
  value: number
  billingType: CrmCustomerBillingType
  status: CrmCustomerContractStatus
  endDate: Date | null
  renewalDate: Date | null
}

/** When a contract is next due: its renewal date, else its end date. */
export function contractDueAt(contract: ContractLike): Date | null {
  return contract.renewalDate ?? contract.endDate
}

/** Active in the books and not past its end date. */
export function isContractLive(contract: ContractLike, now: Date): boolean {
  if (contract.status !== 'ACTIVE') return false
  return !contract.endDate || contract.endDate.getTime() >= now.getTime()
}

/** Monthly recurring revenue of one contract. */
export function contractMrr(contract: ContractLike): number {
  if (contract.billingType === 'MONTHLY') return contract.value
  if (contract.billingType === 'YEARLY') return contract.value / 12
  return 0
}

export interface ContractsSummary {
  products: string[]
  activeContracts: number
  mrr: number
  totalValue: number
  nextDueAt: Date | null
}

/** The figures of the list columns, from the live contracts only. */
export function summarizeContracts(
  contracts: ContractLike[],
  now: Date,
): ContractsSummary {
  const live = contracts.filter((contract) => isContractLive(contract, now))
  const dues = live
    .map(contractDueAt)
    .filter((date): date is Date => date !== null)
    .sort((a, b) => a.getTime() - b.getTime())

  return {
    products: [...new Set(live.map((contract) => contract.name))],
    activeContracts: live.length,
    mrr: round2(live.reduce((sum, c) => sum + contractMrr(c), 0)),
    totalValue: round2(live.reduce((sum, c) => sum + c.value, 0)),
    nextDueAt: dues[0] ?? null,
  }
}

const round2 = (value: number) => Math.round(value * 100) / 100

export interface LineItemLike {
  id: string
  productId: string | null
  name: string
  total: number
  billingType: CrmCustomerBillingType
}

export interface NewContractFromLineItem {
  lineItemId: string
  productId: string | null
  name: string
  value: number
  billingType: CrmCustomerBillingType
  startDate: Date
  endDate: null
  renewalDate: Date | null
  autoRenew: boolean
}

function addMonths(date: Date, months: number): Date {
  const next = new Date(date)
  next.setUTCMonth(next.getUTCMonth() + months)
  return next
}

/**
 * One contract per line item of the won deal: recurring ones renew every
 * period on their own, one-time ones have no due date.
 */
export function contractsFromLineItems(
  items: LineItemLike[],
  startDate: Date,
): NewContractFromLineItem[] {
  return items.map((item) => {
    const months =
      item.billingType === 'MONTHLY'
        ? 1
        : item.billingType === 'YEARLY'
          ? 12
          : 0
    return {
      lineItemId: item.id,
      productId: item.productId,
      name: item.name,
      value: item.total,
      billingType: item.billingType,
      startDate,
      endDate: null,
      renewalDate: months > 0 ? addMonths(startDate, months) : null,
      autoRenew: months > 0,
    }
  })
}

/** Moment before which a customer with no activity counts as dormant. */
export function inactivityCutoff(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS)
}

export interface InactivityFacts {
  status: 'ACTIVE' | 'INACTIVE'
  statusAuto: boolean
  hasLiveContract: boolean
  /** Latest sign of life: own activity, notes, tasks, e-mails, won deals. */
  lastActivityAt: Date
}

export type InactivityVerdict = 'INACTIVATE' | 'REACTIVATE' | 'KEEP'

/**
 * The daily rule. An active customer with no live contract and no activity
 * since the cutoff goes inactive; one the worker had inactivated comes back
 * when a live contract shows up. A manual inactivation is left alone.
 */
export function inactivityVerdict(
  facts: InactivityFacts,
  cutoff: Date,
): InactivityVerdict {
  if (facts.status === 'ACTIVE') {
    const dormant = facts.lastActivityAt.getTime() < cutoff.getTime()
    return !facts.hasLiveContract && dormant ? 'INACTIVATE' : 'KEEP'
  }
  return facts.statusAuto && facts.hasLiveContract ? 'REACTIVATE' : 'KEEP'
}
