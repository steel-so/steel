import type { CrmCampaignCustomerFilters } from '@/src/schemas/crm-customer-campaign.schema'
import { CRM_AT_RISK_DEFAULT_DAYS } from '@/src/schemas/crm-customer-campaign.schema'
import type { CampaignCandidate } from './audience'

/**
 * Customers as a campaign source. Pure: the repository loads the customers
 * with their contacts and contracts, this decides who matches the filters and
 * turns each match into the candidate the audience logic dedupes.
 */

const DAY_MS = 86_400_000
const SAO_PAULO_OFFSET = '-03:00'
const MAX_PRODUCT_NAMES = 3
const PRODUCT_FALLBACK = 'seu produto'
const DUE_DATE_FALLBACK = 'em breve'

export interface CustomerContactRecord {
  id: string
  name: string
  emails: string[]
  phones: string[]
}

export interface CustomerContractRecord {
  productId: string | null
  name: string
  status: 'ACTIVE' | 'EXPIRED' | 'CANCELED' | 'RENEWED'
  endDate: Date | null
  renewalDate: Date | null
  createdAt?: Date
}

export interface CustomerAudienceRecord {
  id: string
  status: 'ACTIVE' | 'INACTIVE'
  customerSince: Date
  lastActivityAt: Date
  accountOwnerId: string | null
  sourceLeadId: string | null
  person: CustomerContactRecord | null
  company:
    | (CustomerContactRecord & { people: CustomerContactRecord[] })
    | null
  contracts: CustomerContractRecord[]
}

function isLive(contract: CustomerContractRecord, now: Date): boolean {
  if (contract.status !== 'ACTIVE') return false
  return !contract.endDate || contract.endDate.getTime() >= now.getTime()
}

function isExpired(contract: CustomerContractRecord, now: Date): boolean {
  if (contract.status === 'EXPIRED') return true
  return (
    contract.status === 'ACTIVE' &&
    contract.endDate !== null &&
    contract.endDate.getTime() < now.getTime()
  )
}

function dueAt(contract: CustomerContractRecord): Date | null {
  return contract.renewalDate ?? contract.endDate
}

function hasExpiredContractOnly(
  contracts: CustomerContractRecord[],
  now: Date,
): boolean {
  return (
    contracts.some((contract) => isExpired(contract, now)) &&
    !contracts.some((contract) => isLive(contract, now))
  )
}

function startOfDay(day: string): Date {
  return new Date(`${day}T00:00:00${SAO_PAULO_OFFSET}`)
}

function endOfDay(day: string): Date {
  return new Date(`${day}T23:59:59.999${SAO_PAULO_OFFSET}`)
}

/** `true` when the customer belongs to the audience described by the filters. */
export function customerMatchesFilters(
  customer: CustomerAudienceRecord,
  filters: CrmCampaignCustomerFilters,
  now: Date,
): boolean {
  if (
    filters.statuses.length > 0 &&
    !filters.statuses.includes(customer.status)
  ) {
    return false
  }

  if (
    filters.productIds.length > 0 &&
    !customer.contracts.some(
      (contract) =>
        contract.productId !== null &&
        filters.productIds.includes(contract.productId),
    )
  ) {
    return false
  }

  if (filters.contractExpiringInDays !== undefined) {
    const limit = now.getTime() + filters.contractExpiringInDays * DAY_MS
    const expiring = customer.contracts.some((contract) => {
      if (!isLive(contract, now)) return false
      const due = dueAt(contract)
      return due !== null && due.getTime() <= limit
    })
    if (!expiring) return false
  }

  if (
    filters.contractExpired &&
    !hasExpiredContractOnly(customer.contracts, now)
  ) {
    return false
  }

  if (filters.atRisk) {
    const days = filters.noActivityDays ?? CRM_AT_RISK_DEFAULT_DAYS
    const dormant =
      customer.lastActivityAt.getTime() < now.getTime() - days * DAY_MS
    const risky =
      customer.status === 'ACTIVE' &&
      (dormant || hasExpiredContractOnly(customer.contracts, now))
    if (!risky) return false
  } else if (filters.noActivityDays !== undefined) {
    const cutoff = now.getTime() - filters.noActivityDays * DAY_MS
    if (customer.lastActivityAt.getTime() >= cutoff) return false
  }

  if (
    filters.customerSinceFrom &&
    customer.customerSince < startOfDay(filters.customerSinceFrom)
  ) {
    return false
  }
  if (
    filters.customerSinceTo &&
    customer.customerSince > endOfDay(filters.customerSinceTo)
  ) {
    return false
  }

  if (
    filters.accountOwnerIds.length > 0 &&
    (!customer.accountOwnerId ||
      !filters.accountOwnerIds.includes(customer.accountOwnerId))
  ) {
    return false
  }

  return true
}

function reachable(contact: CustomerContactRecord | null | undefined) {
  return Boolean(contact && (contact.emails[0] || contact.phones[0]))
}

/**
 * The contact a customer is reached through: its person, else its company,
 * else the first person of the company that has an e-mail or a phone. A person
 * without either borrows the company's.
 */
export function customerToCandidate(
  customer: CustomerAudienceRecord,
): CampaignCandidate {
  const { person, company } = customer
  const companyContact = company
    ? { name: company.name, emails: company.emails, phones: company.phones }
    : null
  const companyPerson = company?.people.find(reachable) ?? null

  const primary = person ?? (reachable(company) ? null : companyPerson)
  const name = primary?.name ?? company?.name ?? ''
  const email =
    primary?.emails[0] ??
    companyContact?.emails[0] ??
    companyPerson?.emails[0] ??
    null
  const phone =
    primary?.phones[0] ??
    companyContact?.phones[0] ??
    companyPerson?.phones[0] ??
    null

  return {
    customerId: customer.id,
    personId: primary?.id ?? null,
    leadId: customer.sourceLeadId,
    name,
    email,
    phone,
  }
}

/** Matching customers → candidates, oldest customers first. */
export function resolveCustomerCandidates(
  customers: CustomerAudienceRecord[],
  filters: CrmCampaignCustomerFilters,
  now: Date,
): CampaignCandidate[] {
  return customers
    .filter((customer) => customerMatchesFilters(customer, filters, now))
    .sort((a, b) => a.customerSince.getTime() - b.customerSince.getTime())
    .map(customerToCandidate)
}

const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

export interface CustomerContractVariables {
  /** Live products (or the latest contract's when none is live). */
  contractedProduct: string
  /** Next renewal/end date of the live contracts, dd/mm/aaaa. */
  contractDueDate: string
}

/** Values of `{{produto_contratado}}` and `{{vencimento_contrato}}`. */
export function customerContractVariables(
  contracts: CustomerContractRecord[],
  now: Date,
): CustomerContractVariables {
  const live = contracts.filter((contract) => isLive(contract, now))
  const source = live.length > 0 ? live : contracts.slice(-1)
  const names = [...new Set(source.map((contract) => contract.name))]
  const shown = names.slice(0, MAX_PRODUCT_NAMES)
  const extra = names.length - shown.length
  const product =
    shown.length === 0
      ? ''
      : `${shown.join(', ')}${extra > 0 ? ` e mais ${extra}` : ''}`

  const dues = live
    .map(dueAt)
    .filter((date): date is Date => date !== null)
    .sort((a, b) => a.getTime() - b.getTime())

  return {
    contractedProduct: product,
    contractDueDate: dues[0] ? dateFormat.format(dues[0]) : '',
  }
}

/** Same values with the wording used when the customer has none. */
export function withVariableFallbacks(
  variables: Partial<CustomerContractVariables>,
): CustomerContractVariables {
  return {
    contractedProduct: variables.contractedProduct?.trim() || PRODUCT_FALLBACK,
    contractDueDate: variables.contractDueDate?.trim() || DUE_DATE_FALLBACK,
  }
}
