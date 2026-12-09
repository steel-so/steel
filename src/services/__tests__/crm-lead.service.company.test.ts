import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmCompany } from '@/src/__tests__/factories/crm-company.factory'
import { createFakeCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { notFound } from '@/src/errors'
import { ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-activity.repository')
vi.mock('@/src/services/crm-lead-contact-sync', () => ({
  syncLeadContacts: vi.fn(),
}))
vi.mock('@/src/services/crm-notifications')
vi.mock('@/src/services/crm-lead-customer-hook', () => ({
  ensureCustomerForWonLead: vi.fn(),
}))
vi.mock('@/src/services/crm-workflow-dispatcher')
vi.mock('@/src/services/crm-company.service', () => ({
  CrmCompanyService: { create: vi.fn() },
}))
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-lead.repository')
vi.mock('@/src/repositories/crm-company.repository')
vi.mock('@/src/repositories/crm-lead-scoring-rule.repository')
vi.mock('@/src/repositories/crm-lead-routing-rule.repository')

import { CrmCompanyRepository } from '@/src/repositories/crm-company.repository'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadRoutingRuleRepository } from '@/src/repositories/crm-lead-routing-rule.repository'
import { CrmLeadScoringRuleRepository } from '@/src/repositories/crm-lead-scoring-rule.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { CrmCompanyService } from '@/src/services/crm-company.service'
import { CrmLeadService } from '../crm-lead.service'

const leadRepo = vi.mocked(CrmLeadRepository)
const companyRepo = vi.mocked(CrmCompanyRepository)
const companyService = vi.mocked(CrmCompanyService)

const base = {
  name: 'Jane',
  emails: ['a@b.com'],
  phones: [],
  source: 'Site',
}

beforeEach(() => {
  vi.mocked(MembershipRepository).findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role: 'MEMBER' })),
  )
  vi.mocked(
    CrmLeadScoringRuleRepository,
  ).listActiveByWorkspace.mockResolvedValue(ok([]))
  vi.mocked(
    CrmLeadRoutingRuleRepository,
  ).listActiveByWorkspace.mockResolvedValue(ok([]))
  leadRepo.findOpenByContacts.mockResolvedValue(ok(null))
  leadRepo.create.mockResolvedValue(ok(createFakeCrmLead()))
})

describe('CrmLeadService.create() with a company', () => {
  it('links an existing company by id', async () => {
    companyRepo.findById.mockResolvedValue(
      ok(createFakeCrmCompany({ id: 'c1' })),
    )

    expectOk(
      await CrmLeadService.create('u1', 'ws1', { ...base, companyId: 'c1' }),
    )

    expect(leadRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: 'c1' }),
    )
  })

  it('rejects a company that is not in the workspace', async () => {
    companyRepo.findById.mockResolvedValue({
      ok: false,
      error: notFound('CrmCompany'),
    })

    expectErr(
      await CrmLeadService.create('u1', 'ws1', { ...base, companyId: 'x' }),
    )

    expect(leadRepo.create).not.toHaveBeenCalled()
  })

  it('creates the company from a new CNPJ and links the lead to it', async () => {
    companyRepo.findByCnpj.mockResolvedValue(ok(null))
    companyService.create.mockResolvedValue(
      ok(createFakeCrmCompany({ id: 'c9', name: 'Acme' }) as never),
    )
    companyRepo.findById.mockResolvedValue(
      ok(createFakeCrmCompany({ id: 'c9' })),
    )

    expectOk(
      await CrmLeadService.create('u1', 'ws1', {
        ...base,
        newCompany: { cnpj: '11.222.333/0001-81', name: 'Acme' },
      }),
    )

    expect(companyService.create).toHaveBeenCalledWith(
      'u1',
      'ws1',
      expect.objectContaining({ cnpj: '11222333000181', name: 'Acme' }),
    )
    expect(leadRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: 'c9', company: 'Acme' }),
    )
  })

  it('reuses the company that already has the CNPJ', async () => {
    companyRepo.findByCnpj.mockResolvedValue(
      ok(createFakeCrmCompany({ id: 'c5', name: 'Velha' })),
    )
    companyRepo.findById.mockResolvedValue(
      ok(createFakeCrmCompany({ id: 'c5' })),
    )

    expectOk(
      await CrmLeadService.create('u1', 'ws1', {
        ...base,
        newCompany: { cnpj: '11222333000181' },
      }),
    )

    expect(companyService.create).not.toHaveBeenCalled()
    expect(leadRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: 'c5' }),
    )
  })

  it('does not create the company when the lead is a duplicate', async () => {
    leadRepo.findOpenByContacts.mockResolvedValue(ok(createFakeCrmLead()))

    expectErr(
      await CrmLeadService.create('u1', 'ws1', {
        ...base,
        newCompany: { cnpj: '11222333000181' },
      }),
    )

    expect(companyService.create).not.toHaveBeenCalled()
  })
})
