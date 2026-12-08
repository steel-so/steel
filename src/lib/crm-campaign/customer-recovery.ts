/**
 * Recovery metrics of a customer campaign. A customer enrolled while INACTIVE
 * counts as recovered when it is ACTIVE again since the enrollment; any
 * enrolled customer counts as recovered when a deal was won for it after the
 * enrollment. Pure: the repository collects the facts.
 */

export type RecoveryReason = 'REACTIVATED' | 'WON_DEAL'

export interface RecoveryEnrollment {
  customerId: string
  customerStatus: 'ACTIVE' | 'INACTIVE'
  enrolledAt: Date
}

export interface RecoveryCustomer {
  id: string
  name: string
  status: 'ACTIVE' | 'INACTIVE'
  statusChangedAt: Date
  personId: string | null
  companyId: string | null
  sourceLeadId: string | null
  leadPersonIds: string[]
}

export interface RecoveryWonDeal {
  wonAt: Date
  companyId: string | null
  leadId: string | null
  convertedPersonId: string | null
}

export interface RecoveredCustomer {
  customerId: string
  name: string
  reasons: RecoveryReason[]
  /** First moment the customer counted as recovered. */
  recoveredAt: Date
}

export interface RecoverySummary {
  enrolled: number
  wereInactive: number
  recovered: number
  reactivated: number
  wonDeal: number
  /** recovered / enrolled, 0..1; null without enrollments. */
  rate: number | null
  customers: RecoveredCustomer[]
}

function dealBelongsTo(deal: RecoveryWonDeal, customer: RecoveryCustomer) {
  return (
    (customer.companyId !== null && deal.companyId === customer.companyId) ||
    (customer.sourceLeadId !== null && deal.leadId === customer.sourceLeadId) ||
    (customer.personId !== null &&
      deal.convertedPersonId === customer.personId)
  )
}

export function summarizeRecovery(
  enrollments: RecoveryEnrollment[],
  customers: RecoveryCustomer[],
  deals: RecoveryWonDeal[],
): RecoverySummary {
  const byId = new Map(customers.map((customer) => [customer.id, customer]))
  const recovered: RecoveredCustomer[] = []
  let wereInactive = 0
  let reactivated = 0
  let wonDeal = 0

  for (const enrollment of enrollments) {
    const customer = byId.get(enrollment.customerId)
    if (!customer) continue
    if (enrollment.customerStatus === 'INACTIVE') wereInactive++

    const reasons: RecoveryReason[] = []
    const moments: Date[] = []

    if (
      enrollment.customerStatus === 'INACTIVE' &&
      customer.status === 'ACTIVE' &&
      customer.statusChangedAt.getTime() > enrollment.enrolledAt.getTime()
    ) {
      reasons.push('REACTIVATED')
      moments.push(customer.statusChangedAt)
      reactivated++
    }

    const won = deals
      .filter(
        (deal) =>
          deal.wonAt.getTime() > enrollment.enrolledAt.getTime() &&
          dealBelongsTo(deal, customer),
      )
      .sort((a, b) => a.wonAt.getTime() - b.wonAt.getTime())[0]
    if (won) {
      reasons.push('WON_DEAL')
      moments.push(won.wonAt)
      wonDeal++
    }

    if (reasons.length === 0) continue
    recovered.push({
      customerId: customer.id,
      name: customer.name,
      reasons,
      recoveredAt: new Date(Math.min(...moments.map((m) => m.getTime()))),
    })
  }

  recovered.sort((a, b) => b.recoveredAt.getTime() - a.recoveredAt.getTime())
  return {
    enrolled: enrollments.length,
    wereInactive,
    recovered: recovered.length,
    reactivated,
    wonDeal,
    rate: enrollments.length > 0 ? recovered.length / enrollments.length : null,
    customers: recovered,
  }
}
