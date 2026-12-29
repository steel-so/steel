import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { notFound } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-company.repository')
vi.mock('@/src/repositories/crm-lead.repository')
vi.mock('@/src/repositories/crm-opportunity.repository')
vi.mock('@/src/repositories/crm-person.repository')
vi.mock('@/src/repositories/membership.repository')

import { CrmCompanyRepository } from '@/src/repositories/crm-company.repository'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmOpportunityRepository } from '@/src/repositories/crm-opportunity.repository'
import { CrmPersonRepository } from '@/src/repositories/crm-person.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { assertLinkedRecords } from '../crm-linked-records'

const LOOKUPS = {
  companyId: vi.mocked(CrmCompanyRepository.findById),
  personId: vi.mocked(CrmPersonRepository.findById),
  opportunityId: vi.mocked(CrmOpportunityRepository.findById),
  leadId: vi.mocked(CrmLeadRepository.findById),
}
const membership = vi.mocked(MembershipRepository.findByUserAndWorkspace)

beforeEach(() => {
  for (const lookup of Object.values(LOOKUPS)) {
    lookup.mockResolvedValue(ok({} as never))
  }
  membership.mockResolvedValue(ok(createFakeMembership({ role: 'MEMBER' })))
})

describe('assertLinkedRecords', () => {
  it.each(Object.keys(LOOKUPS) as (keyof typeof LOOKUPS)[])(
    'should refuse a %s that is not in the workspace',
    async (key) => {
      LOOKUPS[key].mockResolvedValue(err(notFound('Registro')))
      expectErr(
        await assertLinkedRecords('ws1', { [key]: 'x1' }),
        'RESOURCE_NOT_FOUND',
      )
      expect(LOOKUPS[key]).toHaveBeenCalledWith('x1', 'ws1')
    },
  )

  it('should refuse a person who is not a member', async () => {
    membership.mockResolvedValue(err(notFound('Membership')))
    expect((await assertLinkedRecords('ws1', { memberId: 'u9' })).ok).toBe(
      false,
    )
  })

  it('should accept links of the workspace', async () => {
    expectOk(
      await assertLinkedRecords('ws1', {
        companyId: 'c1',
        personId: 'p1',
        opportunityId: 'o1',
        leadId: 'l1',
        memberId: 'u1',
      }),
    )
  })

  it('should skip empty and unchanged links', async () => {
    LOOKUPS.companyId.mockResolvedValue(err(notFound('Empresa')))
    expectOk(
      await assertLinkedRecords(
        'ws1',
        { companyId: 'c1', personId: null },
        { companyId: 'c1' },
      ),
    )
    expect(LOOKUPS.companyId).not.toHaveBeenCalled()
    expect(LOOKUPS.personId).not.toHaveBeenCalled()
  })
})
