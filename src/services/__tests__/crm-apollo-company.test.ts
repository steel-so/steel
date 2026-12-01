import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prismaMock, createMock } = vi.hoisted(() => ({
  prismaMock: {
    crmCompany: { findFirst: vi.fn() },
    crmLead: { updateMany: vi.fn() },
  },
  createMock: vi.fn(),
}))

vi.mock('@/lib/axiom/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/src/repositories/crm-company.repository', () => ({
  CrmCompanyRepository: { create: createMock },
}))

import { linkApolloLeadCompany } from '../crm-apollo-company'

const base = { workspaceId: 'w1', createdById: 'u1', leadId: 'l1' }

describe('linkApolloLeadCompany', () => {
  beforeEach(() => vi.clearAllMocks())

  it('does nothing without a company name', async () => {
    await linkApolloLeadCompany({ ...base, companyName: '  ' })
    expect(prismaMock.crmCompany.findFirst).not.toHaveBeenCalled()
  })

  it('links the existing company with the same name', async () => {
    prismaMock.crmCompany.findFirst.mockResolvedValue({ id: 'c1' })
    await linkApolloLeadCompany({ ...base, companyName: 'Acme' })
    expect(createMock).not.toHaveBeenCalled()
    expect(prismaMock.crmLead.updateMany).toHaveBeenCalledWith({
      where: { id: 'l1', workspaceId: 'w1' },
      data: { companyId: 'c1' },
    })
  })

  it('creates the company when none exists, then links it', async () => {
    prismaMock.crmCompany.findFirst.mockResolvedValue(null)
    createMock.mockResolvedValue({ ok: true, value: { id: 'c2' } })
    await linkApolloLeadCompany({ ...base, companyName: 'Acme' })
    expect(createMock).toHaveBeenCalledWith({
      workspaceId: 'w1',
      createdById: 'u1',
      name: 'Acme',
    })
    expect(prismaMock.crmLead.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { companyId: 'c2' } }),
    )
  })

  it('never throws: the lead is already saved', async () => {
    prismaMock.crmCompany.findFirst.mockRejectedValue(new Error('db'))
    await expect(
      linkApolloLeadCompany({ ...base, companyName: 'Acme' }),
    ).resolves.toBeUndefined()
  })
})
