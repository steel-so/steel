import { describe, expect, it } from 'vitest'
import {
  type RecoveryCustomer,
  type RecoveryEnrollment,
  summarizeRecovery,
} from '@/src/lib/crm-campaign/customer-recovery'

const ENROLLED_AT = new Date('2026-12-01T12:00:00.000Z')
const BEFORE = new Date('2026-11-20T12:00:00.000Z')
const AFTER = new Date('2026-12-10T12:00:00.000Z')

function enrollment(
  overrides: Partial<RecoveryEnrollment> = {},
): RecoveryEnrollment {
  return {
    customerId: 'cu1',
    customerStatus: 'INACTIVE',
    enrolledAt: ENROLLED_AT,
    ...overrides,
  }
}

function customer(overrides: Partial<RecoveryCustomer> = {}): RecoveryCustomer {
  return {
    id: 'cu1',
    name: 'Acme',
    status: 'INACTIVE',
    statusChangedAt: BEFORE,
    personId: null,
    companyId: 'c1',
    sourceLeadId: null,
    leadPersonIds: [],
    ...overrides,
  }
}

describe('summarizeRecovery', () => {
  it('should count a customer back to ACTIVE after the enrollment', () => {
    const summary = summarizeRecovery(
      [enrollment()],
      [customer({ status: 'ACTIVE', statusChangedAt: AFTER })],
      [],
    )
    expect(summary).toMatchObject({
      enrolled: 1,
      wereInactive: 1,
      recovered: 1,
      reactivated: 1,
      wonDeal: 0,
      rate: 1,
    })
    expect(summary.customers[0]).toMatchObject({
      customerId: 'cu1',
      reasons: ['REACTIVATED'],
      recoveredAt: AFTER,
    })
  })

  it('should not count a customer that was already ACTIVE before the enrollment', () => {
    const summary = summarizeRecovery(
      [enrollment()],
      [customer({ status: 'ACTIVE', statusChangedAt: BEFORE })],
      [],
    )
    expect(summary.recovered).toBe(0)
  })

  it('should not count a customer still INACTIVE', () => {
    const summary = summarizeRecovery([enrollment()], [customer()], [])
    expect(summary).toMatchObject({ enrolled: 1, recovered: 0, rate: 0 })
  })

  it('should count a deal won after the enrollment for the company', () => {
    const summary = summarizeRecovery(
      [enrollment({ customerStatus: 'ACTIVE' })],
      [customer({ status: 'ACTIVE' })],
      [
        {
          wonAt: AFTER,
          companyId: 'c1',
          leadId: null,
          convertedPersonId: null,
        },
      ],
    )
    expect(summary).toMatchObject({
      recovered: 1,
      wonDeal: 1,
      reactivated: 0,
      wereInactive: 0,
    })
    expect(summary.customers[0].reasons).toEqual(['WON_DEAL'])
  })

  it('should match a won deal through the source lead or the person', () => {
    const lead = summarizeRecovery(
      [enrollment()],
      [customer({ companyId: null, sourceLeadId: 'l1' })],
      [
        {
          wonAt: AFTER,
          companyId: null,
          leadId: 'l1',
          convertedPersonId: null,
        },
      ],
    )
    expect(lead.wonDeal).toBe(1)

    const person = summarizeRecovery(
      [enrollment()],
      [customer({ companyId: null, personId: 'p1' })],
      [
        {
          wonAt: AFTER,
          companyId: null,
          leadId: 'other',
          convertedPersonId: 'p1',
        },
      ],
    )
    expect(person.wonDeal).toBe(1)
  })

  it('should ignore deals won before the enrollment or for other customers', () => {
    const summary = summarizeRecovery(
      [enrollment()],
      [customer()],
      [
        {
          wonAt: BEFORE,
          companyId: 'c1',
          leadId: null,
          convertedPersonId: null,
        },
        {
          wonAt: AFTER,
          companyId: 'c2',
          leadId: null,
          convertedPersonId: null,
        },
      ],
    )
    expect(summary.recovered).toBe(0)
  })

  it('should list both reasons once and use the earliest moment', () => {
    const wonAt = new Date('2026-12-05T12:00:00.000Z')
    const summary = summarizeRecovery(
      [enrollment()],
      [customer({ status: 'ACTIVE', statusChangedAt: AFTER })],
      [{ wonAt, companyId: 'c1', leadId: null, convertedPersonId: null }],
    )
    expect(summary.recovered).toBe(1)
    expect(summary.customers[0]).toMatchObject({
      reasons: ['REACTIVATED', 'WON_DEAL'],
      recoveredAt: wonAt,
    })
  })

  it('should return a null rate without enrollments', () => {
    expect(summarizeRecovery([], [], [])).toMatchObject({
      enrolled: 0,
      recovered: 0,
      rate: null,
      customers: [],
    })
  })

  it('should skip enrollments whose customer is gone', () => {
    const summary = summarizeRecovery([enrollment()], [], [])
    expect(summary).toMatchObject({ enrolled: 1, recovered: 0 })
  })
})
