/**
 * Customer contract renewals: buckets, the scheduling windows of the daily
 * job, the term extension of a won renewal and the board KPIs. Pure and
 * client-safe.
 */

const DAY_MS = 86_400_000

export type RenewalBilling = 'ONE_TIME' | 'MONTHLY' | 'YEARLY'
export type RenewalContractStatus =
  | 'ACTIVE'
  | 'EXPIRED'
  | 'CANCELED'
  | 'RENEWED'
export type RenewalStatus =
  | 'PENDING'
  | 'IN_NEGOTIATION'
  | 'RENEWED'
  | 'NOT_RENEWED'
  | 'CHURNED'

export const CRM_RENEWAL_STATUSES = [
  'PENDING',
  'IN_NEGOTIATION',
  'RENEWED',
  'NOT_RENEWED',
  'CHURNED',
] as const

export const CRM_RENEWAL_STATUS_LABELS: Record<RenewalStatus, string> = {
  PENDING: 'Pendente',
  IN_NEGOTIATION: 'Em negociação',
  RENEWED: 'Renovado',
  NOT_RENEWED: 'Não renovado',
  CHURNED: 'Churn',
}

/** Statuses that close the renewal as lost; they ask for a churn reason. */
export const LOST_RENEWAL_STATUSES: readonly RenewalStatus[] = [
  'NOT_RENEWED',
  'CHURNED',
]

export type RenewalBucket = 'OVERDUE' | 'D0_30' | 'D31_60' | 'D61_90' | 'LATER'

export const RENEWAL_BUCKETS: RenewalBucket[] = [
  'OVERDUE',
  'D0_30',
  'D31_60',
  'D61_90',
  'LATER',
]

export const RENEWAL_BUCKET_LABELS: Record<RenewalBucket, string> = {
  OVERDUE: 'Vencidos',
  D0_30: '0 a 30 dias',
  D31_60: '31 a 60 dias',
  D61_90: '61 a 90 dias',
  LATER: 'Depois de 90 dias',
}

/** Days before the due date at which the owner is warned. */
export const RENEWAL_NOTICE_DAYS = [90, 60, 30, 7] as const
export type RenewalNoticeStage =
  | (typeof RENEWAL_NOTICE_DAYS)[number]
  | 'EXPIRED'

export interface RenewalContractFacts {
  billingType: RenewalBilling
  status: RenewalContractStatus
  renewalStatus: RenewalStatus
  autoRenew: boolean
  startDate: Date
  endDate: Date | null
  renewalDate: Date | null
}

/** When the contract is next due: its renewal date, else its end date. */
export function renewalDueAt(
  contract: Pick<RenewalContractFacts, 'endDate' | 'renewalDate'>,
): Date | null {
  return contract.renewalDate ?? contract.endDate
}

const startOfUtcDay = (date: Date) =>
  Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())

/** Whole calendar days from `now` to `due`; negative when overdue. */
export function daysUntil(due: Date, now: Date): number {
  return Math.round((startOfUtcDay(due) - startOfUtcDay(now)) / DAY_MS)
}

export function renewalBucket(days: number): RenewalBucket {
  if (days < 0) return 'OVERDUE'
  if (days <= 30) return 'D0_30'
  if (days <= 60) return 'D31_60'
  if (days <= 90) return 'D61_90'
  return 'LATER'
}

/**
 * Contracts that come up for renewal: a term with a due date. A monthly
 * contract with no end date rolls on its own every month and never does.
 */
export function isRenewable(contract: RenewalContractFacts): boolean {
  if (contract.status !== 'ACTIVE' && contract.status !== 'EXPIRED') {
    return false
  }
  if (!renewalDueAt(contract)) return false
  if (contract.billingType === 'MONTHLY' && !contract.endDate) return false
  return true
}

/** The renewal is still to be decided (not renewed, not lost). */
export function isRenewalOpen(status: RenewalStatus): boolean {
  return status === 'PENDING' || status === 'IN_NEGOTIATION'
}

/**
 * The daily job opens the renewal deal once the due date is inside the lead
 * window (or already past). A contract renewed earlier counts again for its
 * new term; one deal per contract and term is guaranteed by the unique key.
 */
export function needsRenewalOpportunity(
  contract: RenewalContractFacts,
  now: Date,
  leadDays: number,
): boolean {
  if (!isRenewable(contract) || contract.status !== 'ACTIVE') return false
  if (
    contract.renewalStatus !== 'PENDING' &&
    contract.renewalStatus !== 'RENEWED'
  ) {
    return false
  }
  const due = renewalDueAt(contract)
  return due !== null && daysUntil(due, now) <= leadDays
}

/** An overdue, non-auto-renewing active contract is marked expired. */
export function shouldExpire(
  contract: RenewalContractFacts,
  now: Date,
): boolean {
  if (!isRenewable(contract) || contract.status !== 'ACTIVE') return false
  if (contract.autoRenew || !isRenewalOpen(contract.renewalStatus)) return false
  const due = renewalDueAt(contract)
  return due !== null && daysUntil(due, now) < 0
}

/**
 * Notice owed today: the tightest threshold the contract has reached (90, 60,
 * 30, 7 days) or `EXPIRED` once overdue; `null` before 90 days. One stage per
 * run, so a contract first seen at 20 days gets the 30-day notice, not three.
 */
export function renewalNoticeStage(days: number): RenewalNoticeStage | null {
  if (days < 0) return 'EXPIRED'
  const reached = RENEWAL_NOTICE_DAYS.filter((threshold) => days <= threshold)
  if (reached.length === 0) return null
  return Math.min(...reached) as RenewalNoticeStage
}

export const RENEWAL_NOTICE_BODY: Record<RenewalNoticeStage, string> = {
  90: 'Faltam 90 dias para o vencimento.',
  60: 'Faltam 60 dias para o vencimento.',
  30: 'Faltam 30 dias para o vencimento.',
  7: 'Falta uma semana para o vencimento.',
  EXPIRED: 'O contrato venceu sem renovação.',
}

/** Dedupe key of a notice: once per contract, term and stage. */
export function renewalNoticeKey(
  contractId: string,
  due: Date,
  stage: RenewalNoticeStage,
): string {
  return `crm-customer-renewal:${contractId}:${due.toISOString().slice(0, 10)}:${stage}`
}

function addMonthsClamped(date: Date, months: number): Date {
  const next = new Date(date)
  const day = next.getUTCDate()
  next.setUTCDate(1)
  next.setUTCMonth(next.getUTCMonth() + months)
  const lastDay = new Date(
    Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
  ).getUTCDate()
  next.setUTCDate(Math.min(day, lastDay))
  return next
}

/** Length of one renewal term in months, from the billing period. */
export function renewalPeriodMonths(
  contract: Pick<RenewalContractFacts, 'billingType' | 'startDate' | 'endDate'>,
): number {
  if (contract.billingType === 'MONTHLY') return 1
  if (contract.billingType === 'YEARLY') return 12
  if (contract.endDate) {
    const months = Math.round(
      (contract.endDate.getTime() - contract.startDate.getTime()) /
        (DAY_MS * 30.4375),
    )
    if (months >= 1) return months
  }
  return 12
}

const MAX_EXTENSION_STEPS = 240

/**
 * New dates of a renewed contract: both the end and the renewal date move
 * forward by one billing period, and keep moving until the due date is not in
 * the past (a late renewal does not leave the contract overdue again).
 */
export function extendContractTerm(
  contract: Pick<
    RenewalContractFacts,
    'billingType' | 'startDate' | 'endDate' | 'renewalDate'
  >,
  now: Date,
): { endDate: Date | null; renewalDate: Date | null } | null {
  const base = renewalDueAt(contract)
  if (!base) return null
  const months = renewalPeriodMonths(contract)

  let steps = 1
  let due = addMonthsClamped(base, months)
  while (due.getTime() < now.getTime() && steps < MAX_EXTENSION_STEPS) {
    steps++
    due = addMonthsClamped(base, months * steps)
  }
  const shift = months * steps
  return {
    endDate: contract.endDate
      ? addMonthsClamped(contract.endDate, shift)
      : null,
    renewalDate: contract.renewalDate
      ? addMonthsClamped(contract.renewalDate, shift)
      : null,
  }
}

export interface RenewalRowFacts {
  value: number
  status: RenewalStatus
  dueAt: Date
}

export interface BucketSummary {
  bucket: RenewalBucket
  count: number
  value: number
}

const round2 = (value: number) => Math.round(value * 100) / 100

/** Count and value per bucket, every bucket present, in board order. */
export function summarizeBuckets(
  rows: RenewalRowFacts[],
  now: Date,
): BucketSummary[] {
  const totals: Record<RenewalBucket, BucketSummary> = {
    OVERDUE: { bucket: 'OVERDUE', count: 0, value: 0 },
    D0_30: { bucket: 'D0_30', count: 0, value: 0 },
    D31_60: { bucket: 'D31_60', count: 0, value: 0 },
    D61_90: { bucket: 'D61_90', count: 0, value: 0 },
    LATER: { bucket: 'LATER', count: 0, value: 0 },
  }
  for (const row of rows) {
    const summary = totals[renewalBucket(daysUntil(row.dueAt, now))]
    summary.count++
    summary.value = round2(summary.value + row.value)
  }
  return RENEWAL_BUCKETS.map((bucket) => totals[bucket])
}

export interface RenewalKpis {
  renewedCount: number
  lostCount: number
  /** Share renewed among the renewals decided in the period; `null` when none. */
  renewalRate: number | null
  renewedValue: number
  churnedValue: number
  /** Value still to be decided that is overdue or due within 90 days. */
  valueAtRisk: number
}

/**
 * Board KPIs. `resolved` holds the contracts whose renewal was decided in the
 * period; `open` the ones still to be decided.
 */
export function renewalKpis(
  resolved: { value: number; status: RenewalStatus }[],
  open: RenewalRowFacts[],
  now: Date,
): RenewalKpis {
  const renewed = resolved.filter((row) => row.status === 'RENEWED')
  const lost = resolved.filter((row) =>
    LOST_RENEWAL_STATUSES.includes(row.status),
  )
  const decided = renewed.length + lost.length
  const atRisk = open.filter(
    (row) => isRenewalOpen(row.status) && daysUntil(row.dueAt, now) <= 90,
  )
  return {
    renewedCount: renewed.length,
    lostCount: lost.length,
    renewalRate: decided === 0 ? null : renewed.length / decided,
    renewedValue: round2(renewed.reduce((sum, row) => sum + row.value, 0)),
    churnedValue: round2(lost.reduce((sum, row) => sum + row.value, 0)),
    valueAtRisk: round2(atRisk.reduce((sum, row) => sum + row.value, 0)),
  }
}

/** Contract a manually created RENEWAL deal renews: the product's, else the nearest due. */
export function pickRenewalContract<
  T extends { id: string; productId: string | null; dueAt: Date | null },
>(contracts: T[], productId?: string | null): T | null {
  const dated = contracts
    .filter((contract) => contract.dueAt)
    .sort((a, b) => (a.dueAt as Date).getTime() - (b.dueAt as Date).getTime())
  if (productId) {
    const match = dated.find((contract) => contract.productId === productId)
    if (match) return match
  }
  return dated[0] ?? null
}
