import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-email-engagement.repository')
vi.mock('../authz', () => ({ assertModuleMember: vi.fn() }))

import { CrmEmailEngagementRepository } from '@/src/repositories/crm-email-engagement.repository'
import { assertModuleMember } from '../authz'
import { CrmEmailClickRateService as Service } from '../crm-email-click-rate.service'

const repo = vi.mocked(CrmEmailEngagementRepository)
const member = vi.mocked(assertModuleMember)

describe('CrmEmailClickRateService.get', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    member.mockResolvedValue(ok({}) as never)
    repo.campaigns.mockResolvedValue(ok({ delivered: 100, clicked: 10 }))
    repo.newsletters.mockResolvedValue(ok({ delivered: 300, clicked: 60 }))
  })

  it('joins campaigns and newsletters into one rate', async () => {
    const dto = expectOk(await Service.get('u1', 'ws1'))
    expect(dto.total).toEqual({
      delivered: 400,
      clicked: 70,
      ratePercent: 17.5,
    })
    expect(dto.campaigns.ratePercent).toBe(10)
    expect(dto.newsletters.ratePercent).toBe(20)
  })

  it('has no rate when nothing was delivered', async () => {
    repo.campaigns.mockResolvedValue(ok({ delivered: 0, clicked: 0 }))
    repo.newsletters.mockResolvedValue(ok({ delivered: 0, clicked: 0 }))
    const dto = expectOk(await Service.get('u1', 'ws1'))
    expect(dto.total.ratePercent).toBeNull()
  })

  it('forbids non-members before reading anything', async () => {
    member.mockResolvedValue(err(forbidden()) as never)
    expectErr(await Service.get('u1', 'ws1'), 'FORBIDDEN')
    expect(repo.campaigns).not.toHaveBeenCalled()
  })

  it('propagates repository errors', async () => {
    repo.newsletters.mockResolvedValue(err(databaseError('x')))
    expectErr(await Service.get('u1', 'ws1'), 'DATABASE_ERROR')
  })
})
