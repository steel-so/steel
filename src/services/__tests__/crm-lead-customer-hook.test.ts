import { beforeEach, describe, expect, it, vi } from 'vitest'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('../crm-customer.service', () => ({
  CrmCustomerService: { ensureFromLead: vi.fn() },
}))

import { logger } from '@/lib/axiom/logger'
import { CrmCustomerService } from '../crm-customer.service'
import { ensureCustomerForWonLead } from '../crm-lead-customer-hook'

const ensure = vi.mocked(CrmCustomerService.ensureFromLead)
const input = {
  workspaceId: 'ws1',
  leadId: 'l1',
  opportunityId: 'o1',
  actorId: 'u1',
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ensureCustomerForWonLead()', () => {
  it('registers the customer of the won lead', async () => {
    ensure.mockResolvedValue(ok({ customerId: 'c1', created: true }))
    await ensureCustomerForWonLead(input)
    expect(ensure).toHaveBeenCalledWith(input)
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it('logs a failure instead of throwing', async () => {
    ensure.mockResolvedValue(err(databaseError('boom')))
    await expect(ensureCustomerForWonLead(input)).resolves.toBeUndefined()
    expect(logger.warn).toHaveBeenCalledWith(
      'crm.lead_won.customer_failed',
      expect.objectContaining({ leadId: 'l1', code: 'DATABASE_ERROR' }),
    )
  })

  it('swallows a thrown error', async () => {
    ensure.mockRejectedValue(new Error('crash'))
    await expect(ensureCustomerForWonLead(input)).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledWith(
      'crm.lead_won.customer_crashed',
      expect.objectContaining({ leadId: 'l1', message: 'crash' }),
    )
  })

  it('is safe to call again for the same lead', async () => {
    ensure.mockResolvedValue(ok({ customerId: 'c1', created: false }))
    await ensureCustomerForWonLead(input)
    await ensureCustomerForWonLead(input)
    expect(ensure).toHaveBeenCalledTimes(2)
    expect(logger.warn).not.toHaveBeenCalled()
  })
})
