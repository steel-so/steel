import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-lead.repository')
vi.mock('@/src/repositories/crm-lead-links.repository')
vi.mock('../authz', () => ({ assertModuleMember: vi.fn() }))
vi.mock('../crm-lead-funnel-trigger', () => ({
  CrmLeadFunnelTrigger: { fire: vi.fn() },
}))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))

import { auditMutation } from '@/lib/axiom/audit'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadLinksRepository } from '@/src/repositories/crm-lead-links.repository'
import { assertModuleMember } from '../authz'
import { CrmLeadFunnelTrigger } from '../crm-lead-funnel-trigger'
import { CrmLeadLinksService } from '../crm-lead-links.service'

const links = { company: null, opportunities: [] } as never

describe('CrmLeadLinksService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(assertModuleMember).mockResolvedValue(ok({} as never))
    vi.mocked(CrmLeadRepository.findById).mockResolvedValue(ok({} as never))
    vi.mocked(CrmLeadLinksRepository.read).mockResolvedValue(ok(links))
  })

  describe('get', () => {
    it('propagates authorization failures', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await CrmLeadLinksService.get('u', 'w', 'l'), 'FORBIDDEN')
    })

    it('returns the links', async () => {
      expect(expectOk(await CrmLeadLinksService.get('u', 'w', 'l'))).toBe(links)
      expect(assertModuleMember).toHaveBeenCalledWith('u', 'w', 'CRM', {
        resource: 'leads',
        action: 'VIEW',
      })
    })

    it('propagates a read error', async () => {
      vi.mocked(CrmLeadLinksRepository.read).mockResolvedValue(
        err(databaseError('x')),
      )
      expectErr(await CrmLeadLinksService.get('u', 'w', 'l'), 'DATABASE_ERROR')
    })

    it('returns not found when the lead has no links record', async () => {
      vi.mocked(CrmLeadLinksRepository.read).mockResolvedValue(ok(null))
      expectErr(await CrmLeadLinksService.get('u', 'w', 'l'))
    })
  })

  describe('update', () => {
    it('propagates authorization failures', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(
        await CrmLeadLinksService.update('u', 'w', 'l', {}),
        'FORBIDDEN',
      )
    })

    it('propagates a missing lead', async () => {
      vi.mocked(CrmLeadRepository.findById).mockResolvedValue(
        err(databaseError('x')),
      )
      expectErr(await CrmLeadLinksService.update('u', 'w', 'l', {}))
    })

    it('sets the company', async () => {
      vi.mocked(CrmLeadLinksRepository.setCompany).mockResolvedValue(
        ok({ companyFound: true }) as never,
      )
      expectOk(
        await CrmLeadLinksService.update('u', 'w', 'l', { companyId: 'c1' }),
      )
      expect(CrmLeadLinksRepository.setCompany).toHaveBeenCalledWith(
        'l',
        'w',
        'c1',
        'u',
      )
      expect(auditMutation).toHaveBeenCalled()
      expect(CrmLeadFunnelTrigger.fire).not.toHaveBeenCalled()
    })

    it('fails when the company does not exist', async () => {
      vi.mocked(CrmLeadLinksRepository.setCompany).mockResolvedValue(
        ok({ companyFound: false }) as never,
      )
      expectErr(
        await CrmLeadLinksService.update('u', 'w', 'l', { companyId: 'c1' }),
      )
    })

    it('propagates a setCompany error', async () => {
      vi.mocked(CrmLeadLinksRepository.setCompany).mockResolvedValue(
        err(databaseError('x')),
      )
      expectErr(
        await CrmLeadLinksService.update('u', 'w', 'l', { companyId: null }),
        'DATABASE_ERROR',
      )
    })

    it('links an opportunity and fires the funnel trigger', async () => {
      vi.mocked(CrmLeadLinksRepository.setOpportunityLead).mockResolvedValue(
        ok({ found: true }) as never,
      )
      expectOk(
        await CrmLeadLinksService.update('u', 'w', 'l', {
          addOpportunityId: 'o1',
        }),
      )
      expect(CrmLeadLinksRepository.setOpportunityLead).toHaveBeenCalledWith(
        'o1',
        'w',
        'l',
      )
      expect(CrmLeadFunnelTrigger.fire).toHaveBeenCalledWith(
        { workspaceId: 'w', leadId: 'l' },
        'COMMERCIAL_INTEREST',
        'opportunity_linked',
        'o1',
      )
    })

    it('fails linking an unknown opportunity and propagates errors', async () => {
      vi.mocked(
        CrmLeadLinksRepository.setOpportunityLead,
      ).mockResolvedValueOnce(ok({ found: false }) as never)
      expectErr(
        await CrmLeadLinksService.update('u', 'w', 'l', {
          addOpportunityId: 'o1',
        }),
      )
      vi.mocked(
        CrmLeadLinksRepository.setOpportunityLead,
      ).mockResolvedValueOnce(err(databaseError('x')))
      expectErr(
        await CrmLeadLinksService.update('u', 'w', 'l', {
          addOpportunityId: 'o1',
        }),
        'DATABASE_ERROR',
      )
    })

    it('unlinks an opportunity', async () => {
      vi.mocked(CrmLeadLinksRepository.setOpportunityLead).mockResolvedValue(
        ok({ found: true }) as never,
      )
      expectOk(
        await CrmLeadLinksService.update('u', 'w', 'l', {
          removeOpportunityId: 'o2',
        }),
      )
      expect(CrmLeadLinksRepository.setOpportunityLead).toHaveBeenCalledWith(
        'o2',
        'w',
        null,
        'l',
      )
      expect(CrmLeadFunnelTrigger.fire).not.toHaveBeenCalled()
    })

    it('fails unlinking an unknown opportunity and propagates errors', async () => {
      vi.mocked(
        CrmLeadLinksRepository.setOpportunityLead,
      ).mockResolvedValueOnce(ok({ found: false }) as never)
      expectErr(
        await CrmLeadLinksService.update('u', 'w', 'l', {
          removeOpportunityId: 'o2',
        }),
      )
      vi.mocked(
        CrmLeadLinksRepository.setOpportunityLead,
      ).mockResolvedValueOnce(err(databaseError('x')))
      expectErr(
        await CrmLeadLinksService.update('u', 'w', 'l', {
          removeOpportunityId: 'o2',
        }),
        'DATABASE_ERROR',
      )
    })

    it('only re-reads when the dto changes nothing', async () => {
      expectOk(await CrmLeadLinksService.update('u', 'w', 'l', {}))
      expect(CrmLeadLinksRepository.setCompany).not.toHaveBeenCalled()
      expect(CrmLeadLinksRepository.setOpportunityLead).not.toHaveBeenCalled()
    })
  })

  describe('options', () => {
    it('propagates authorization failures', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(
        await CrmLeadLinksService.options('u', 'w', 'company', undefined),
        'FORBIDDEN',
      )
    })

    it('delegates to the repository', async () => {
      vi.mocked(CrmLeadLinksRepository.options).mockResolvedValue(ok([]))
      expect(
        expectOk(
          await CrmLeadLinksService.options('u', 'w', 'opportunity', 'x'),
        ),
      ).toEqual([])
      expect(CrmLeadLinksRepository.options).toHaveBeenCalledWith(
        'w',
        'opportunity',
        'x',
      )
    })
  })
})
