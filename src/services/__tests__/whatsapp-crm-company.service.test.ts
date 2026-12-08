import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    whatsAppContact: { findFirst: vi.fn() },
    crmPerson: { findFirst: vi.fn() },
    crmLead: { findFirst: vi.fn() },
  },
}))

vi.mock('@/src/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/axiom/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))
vi.mock('../whatsapp-conversation.service', () => ({
  WhatsAppConversationService: { get: vi.fn() },
}))

import { WhatsAppConversationService } from '../whatsapp-conversation.service'
import { WhatsAppCrmCompanyService } from '../whatsapp-crm-company.service'

const company = { id: 'c1', name: 'Acme' }

describe('WhatsAppCrmCompanyService.forConversation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(WhatsAppConversationService.get).mockResolvedValue(
      ok({ contactId: 'ct1', contactWaId: '5581999' }) as never,
    )
    prismaMock.whatsAppContact.findFirst.mockResolvedValue(null)
    prismaMock.crmPerson.findFirst.mockResolvedValue(null)
    prismaMock.crmLead.findFirst.mockResolvedValue(null)
  })

  it('propagates a hidden conversation', async () => {
    vi.mocked(WhatsAppConversationService.get).mockResolvedValue(
      err(forbidden('no')),
    )
    expectErr(
      await WhatsAppCrmCompanyService.forConversation('u', 'w', 'cv'),
      'FORBIDDEN',
    )
  })

  it('uses the company of the linked person', async () => {
    prismaMock.whatsAppContact.findFirst.mockResolvedValue({
      crmPerson: { deletedAt: null, company },
    })
    expect(
      expectOk(await WhatsAppCrmCompanyService.forConversation('u', 'w', 'cv')),
    ).toBe(company)
    expect(prismaMock.crmPerson.findFirst).not.toHaveBeenCalled()
  })

  it('skips a deleted or company-less linked person and matches by phone', async () => {
    prismaMock.whatsAppContact.findFirst.mockResolvedValue({
      crmPerson: { deletedAt: new Date(), company },
    })
    prismaMock.crmPerson.findFirst.mockResolvedValue({ company })
    expect(
      expectOk(await WhatsAppCrmCompanyService.forConversation('u', 'w', 'cv')),
    ).toBe(company)
    expect(prismaMock.crmPerson.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          phones: { hasSome: ['5581999', '+5581999'] },
        }),
      }),
    )
  })

  it('uses the linked company of a lead', async () => {
    prismaMock.whatsAppContact.findFirst.mockResolvedValue({ crmPerson: null })
    prismaMock.crmPerson.findFirst.mockResolvedValue({ company: null })
    prismaMock.crmLead.findFirst.mockResolvedValue({
      company: 'Texto',
      linkedCompany: company,
    })
    expect(
      expectOk(await WhatsAppCrmCompanyService.forConversation('u', 'w', 'cv')),
    ).toBe(company)
  })

  it('falls back to the lead company text', async () => {
    prismaMock.crmLead.findFirst.mockResolvedValue({
      company: '  Texto  ',
      linkedCompany: null,
    })
    expect(
      expectOk(await WhatsAppCrmCompanyService.forConversation('u', 'w', 'cv')),
    ).toEqual({ id: null, name: 'Texto' })
  })

  it('returns null when nothing is known', async () => {
    expect(
      expectOk(await WhatsAppCrmCompanyService.forConversation('u', 'w', 'cv')),
    ).toBeNull()
    prismaMock.crmLead.findFirst.mockResolvedValue({
      company: '   ',
      linkedCompany: null,
    })
    expect(
      expectOk(await WhatsAppCrmCompanyService.forConversation('u', 'w', 'cv')),
    ).toBeNull()
  })

  it('maps a database failure to an error result', async () => {
    prismaMock.whatsAppContact.findFirst.mockRejectedValue(new Error('down'))
    expectErr(
      await WhatsAppCrmCompanyService.forConversation('u', 'w', 'cv'),
      'DATABASE_ERROR',
    )
  })
})
