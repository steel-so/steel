import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden, validationError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-report-entry.repository')
vi.mock('@/src/repositories/crm-report-lookup.repository')
vi.mock('@/src/repositories/membership.repository')
vi.mock('../authz', () => ({ assertModuleMember: vi.fn() }))
vi.mock('../crm-report-provision.service', () => ({
  provisionCrmReports: vi.fn(),
}))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/src/lib/crm-reports/registry', () => ({ findCrmReport: vi.fn() }))
vi.mock('@/src/lib/crm-reports/filters', () => ({
  parseReportFilters: vi.fn(),
  pickFilterParams: vi.fn((params: unknown) => params),
}))
vi.mock('@/src/mappers/crm-report-entry.mapper', () => ({
  toCrmReportEntryDTO: vi.fn((entry: { id: string }) => ({ entry: entry.id })),
  toCrmReportSavedViewDTO: vi.fn((view: { reportKey: string }) => ({
    view: view.reportKey,
  })),
}))

import { auditMutation } from '@/lib/axiom/audit'
import { parseReportFilters } from '@/src/lib/crm-reports/filters'
import { findCrmReport } from '@/src/lib/crm-reports/registry'
import { CrmReportEntryRepository as Entries } from '@/src/repositories/crm-report-entry.repository'
import { CrmReportLookupRepository } from '@/src/repositories/crm-report-lookup.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { assertModuleMember } from '../authz'
import { CrmReportHubService as Service } from '../crm-report-hub.service'
import { provisionCrmReports } from '../crm-report-provision.service'

const dbErr = () => err(databaseError('x'))
const definition = { description: 'd' } as never
const entry = (over: Record<string, unknown> = {}) =>
  ({
    id: 'e1',
    reportKey: 'pipeline',
    name: 'Funil',
    isSystem: false,
    filters: { a: 'b' },
    ...over,
  }) as never

describe('CrmReportHubService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(assertModuleMember).mockResolvedValue(ok({} as never))
    vi.mocked(findCrmReport).mockReturnValue(definition)
    vi.mocked(provisionCrmReports).mockResolvedValue(ok(undefined) as never)
  })

  describe('list', () => {
    it('rejects unauthorized actors', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await Service.list('u', 'w'), 'FORBIDDEN')
    })

    it('propagates provisioning and listing errors', async () => {
      vi.mocked(provisionCrmReports).mockResolvedValueOnce(dbErr() as never)
      expectErr(await Service.list('u', 'w'), 'DATABASE_ERROR')
      vi.mocked(Entries.listByWorkspace).mockResolvedValueOnce(dbErr())
      expectErr(await Service.list('u', 'w'), 'DATABASE_ERROR')
    })

    it('skips entries whose report is no longer registered', async () => {
      vi.mocked(Entries.listByWorkspace).mockResolvedValue(
        ok([entry(), entry({ id: 'e2', reportKey: 'gone' })]),
      )
      vi.mocked(findCrmReport).mockImplementation((key) =>
        key === 'pipeline' ? definition : (undefined as never),
      )
      expect(expectOk(await Service.list('u', 'w'))).toEqual([{ entry: 'e1' }])
    })
  })

  describe('duplicate', () => {
    beforeEach(() => {
      vi.mocked(Entries.findById).mockResolvedValue(ok(entry()))
      vi.mocked(Entries.nextPosition).mockResolvedValue(ok(4))
      vi.mocked(Entries.create).mockResolvedValue(ok(entry({ id: 'e2' })))
    })

    it('rejects unauthorized actors', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await Service.duplicate('u', 'w', 'e1', {}), 'FORBIDDEN')
    })

    it('propagates a lookup error', async () => {
      vi.mocked(Entries.findById).mockResolvedValue(dbErr())
      expectErr(await Service.duplicate('u', 'w', 'e1', {}), 'DATABASE_ERROR')
    })

    it('fails for a missing entry or unregistered report', async () => {
      vi.mocked(Entries.findById).mockResolvedValueOnce(ok(null))
      expectErr(
        await Service.duplicate('u', 'w', 'e1', {}),
        'CRM_REPORT_NOT_FOUND',
      )
      vi.mocked(findCrmReport).mockReturnValue(undefined as never)
      expectErr(
        await Service.duplicate('u', 'w', 'e1', {}),
        'CRM_REPORT_NOT_FOUND',
      )
    })

    it('propagates position and create errors', async () => {
      vi.mocked(Entries.nextPosition).mockResolvedValueOnce(dbErr())
      expectErr(await Service.duplicate('u', 'w', 'e1', {}), 'DATABASE_ERROR')
      vi.mocked(Entries.create).mockResolvedValueOnce(dbErr())
      expectErr(await Service.duplicate('u', 'w', 'e1', {}), 'DATABASE_ERROR')
    })

    it('copies with a default name', async () => {
      expect(expectOk(await Service.duplicate('u', 'w', 'e1', {}))).toEqual({
        entry: 'e2',
      })
      expect(Entries.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Funil (cópia)',
          position: 4,
          isDefault: false,
          isSystem: false,
          filters: { a: 'b' },
          createdById: 'u',
        }),
      )
      expect(auditMutation).toHaveBeenCalled()
    })

    it('uses the given name and falls back to empty filters', async () => {
      vi.mocked(Entries.findById).mockResolvedValue(
        ok(entry({ filters: null })),
      )
      await Service.duplicate('u', 'w', 'e1', { name: 'Meu' })
      expect(Entries.create).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Meu', filters: {} }),
      )
    })
  })

  describe('remove', () => {
    it('rejects unauthorized actors', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await Service.remove('u', 'w', 'e1'), 'FORBIDDEN')
    })

    it('propagates lookup errors and misses', async () => {
      vi.mocked(Entries.findById).mockResolvedValueOnce(dbErr())
      expectErr(await Service.remove('u', 'w', 'e1'), 'DATABASE_ERROR')
      vi.mocked(Entries.findById).mockResolvedValueOnce(ok(null))
      expectErr(await Service.remove('u', 'w', 'e1'), 'CRM_REPORT_NOT_FOUND')
    })

    it('protects system entries', async () => {
      vi.mocked(Entries.findById).mockResolvedValue(
        ok(entry({ isSystem: true })),
      )
      expectErr(await Service.remove('u', 'w', 'e1'), 'CRM_REPORT_PROTECTED')
      expect(Entries.softDelete).not.toHaveBeenCalled()
    })

    it('soft deletes and audits', async () => {
      vi.mocked(Entries.findById).mockResolvedValue(ok(entry()))
      vi.mocked(Entries.softDelete).mockResolvedValueOnce(dbErr())
      expectErr(await Service.remove('u', 'w', 'e1'), 'DATABASE_ERROR')
      vi.mocked(Entries.softDelete).mockResolvedValue(ok(undefined) as never)
      expectOk(await Service.remove('u', 'w', 'e1'))
      expect(Entries.softDelete).toHaveBeenLastCalledWith('e1')
      expect(auditMutation).toHaveBeenCalledTimes(1)
    })
  })

  describe('filterOptions', () => {
    const raw = { campaigns: [1], teams: [2], products: [3], segments: [4] }

    beforeEach(() => {
      vi.mocked(CrmReportLookupRepository.filterOptions).mockResolvedValue(
        ok(raw) as never,
      )
      vi.mocked(MembershipRepository.listWithUserByWorkspace).mockResolvedValue(
        ok([
          { user: { id: 'a', name: 'Ana', email: 'a@x.com' } },
          { user: { id: 'b', name: '', email: 'b@x.com' } },
        ]) as never,
      )
    })

    it('rejects unauthorized actors', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await Service.filterOptions('u', 'w'), 'FORBIDDEN')
    })

    it('propagates lookup errors', async () => {
      vi.mocked(CrmReportLookupRepository.filterOptions).mockResolvedValueOnce(
        dbErr(),
      )
      expectErr(await Service.filterOptions('u', 'w'), 'DATABASE_ERROR')
      vi.mocked(
        MembershipRepository.listWithUserByWorkspace,
      ).mockResolvedValueOnce(dbErr())
      expectErr(await Service.filterOptions('u', 'w'), 'DATABASE_ERROR')
    })

    it('combines lookups, users, origins and stages', async () => {
      const out = expectOk(await Service.filterOptions('u', 'w'))
      expect(out.campaigns).toEqual([1])
      expect(out.users).toEqual([
        { id: 'a', name: 'Ana' },
        { id: 'b', name: 'b@x.com' },
      ])
      expect(out.origins.length).toBeGreaterThan(0)
      expect(out.stages[0]).toEqual({
        value: expect.any(String),
        label: expect.any(String),
      })
    })
  })

  describe('saved views', () => {
    it('getSavedView guards, misses and maps', async () => {
      vi.mocked(assertModuleMember).mockResolvedValueOnce(err(forbidden('no')))
      expectErr(await Service.getSavedView('u', 'w', 'k'), 'FORBIDDEN')
      vi.mocked(findCrmReport).mockReturnValueOnce(undefined as never)
      expectErr(
        await Service.getSavedView('u', 'w', 'k'),
        'CRM_REPORT_NOT_FOUND',
      )
      vi.mocked(Entries.findSavedView).mockResolvedValueOnce(dbErr())
      expectErr(await Service.getSavedView('u', 'w', 'k'), 'DATABASE_ERROR')
      vi.mocked(Entries.findSavedView).mockResolvedValueOnce(ok(null))
      expect(expectOk(await Service.getSavedView('u', 'w', 'k'))).toBeNull()
      vi.mocked(Entries.findSavedView).mockResolvedValueOnce(
        ok({ reportKey: 'k' }) as never,
      )
      expect(expectOk(await Service.getSavedView('u', 'w', 'k'))).toEqual({
        view: 'k',
      })
    })

    it('saveView validates and upserts', async () => {
      const dto = { filters: { period: '30d' } } as never
      vi.mocked(assertModuleMember).mockResolvedValueOnce(err(forbidden('no')))
      expectErr(await Service.saveView('u', 'w', 'k', dto), 'FORBIDDEN')
      vi.mocked(findCrmReport).mockReturnValueOnce(undefined as never)
      expectErr(
        await Service.saveView('u', 'w', 'k', dto),
        'CRM_REPORT_NOT_FOUND',
      )
      vi.mocked(parseReportFilters).mockReturnValueOnce(
        err(validationError('bad')) as never,
      )
      expectErr(await Service.saveView('u', 'w', 'k', dto), 'VALIDATION_ERROR')

      vi.mocked(parseReportFilters).mockReturnValue(ok({}) as never)
      vi.mocked(Entries.upsertSavedView).mockResolvedValueOnce(dbErr())
      expectErr(await Service.saveView('u', 'w', 'k', dto), 'DATABASE_ERROR')
      vi.mocked(Entries.upsertSavedView).mockResolvedValueOnce(
        ok({ reportKey: 'k' }) as never,
      )
      expect(expectOk(await Service.saveView('u', 'w', 'k', dto))).toEqual({
        view: 'k',
      })
      expect(Entries.upsertSavedView).toHaveBeenLastCalledWith('w', 'u', 'k', {
        period: '30d',
      })
    })

    it('clearSavedView guards and deletes', async () => {
      vi.mocked(assertModuleMember).mockResolvedValueOnce(err(forbidden('no')))
      expectErr(await Service.clearSavedView('u', 'w', 'k'), 'FORBIDDEN')
      vi.mocked(findCrmReport).mockReturnValueOnce(undefined as never)
      expectErr(
        await Service.clearSavedView('u', 'w', 'k'),
        'CRM_REPORT_NOT_FOUND',
      )
      vi.mocked(Entries.deleteSavedView).mockResolvedValue(
        ok(undefined) as never,
      )
      expectOk(await Service.clearSavedView('u', 'w', 'k'))
      expect(Entries.deleteSavedView).toHaveBeenCalledWith('w', 'u', 'k')
    })
  })
})
