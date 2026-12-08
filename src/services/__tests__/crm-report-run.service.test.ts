import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden, validationError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-report-lookup.repository')
vi.mock('@/src/repositories/membership.repository')
vi.mock('../authz', () => ({ assertModuleMember: vi.fn() }))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/src/lib/crm-reports/registry', () => ({ findCrmReport: vi.fn() }))
vi.mock('@/src/lib/crm-reports/filters', () => ({
  parseReportFilters: vi.fn(),
  pickFilterParams: vi.fn((params: unknown) => params),
}))
vi.mock('@/src/lib/crm-reports/export', () => ({
  exportReport: vi.fn(),
  REPORT_EXPORT_MAX_ROWS: { csv: 2, xlsx: 2, pdf: 1 },
}))

import { auditMutation } from '@/lib/axiom/audit'
import { exportReport } from '@/src/lib/crm-reports/export'
import { parseReportFilters } from '@/src/lib/crm-reports/filters'
import { findCrmReport } from '@/src/lib/crm-reports/registry'
import { CrmReportLookupRepository } from '@/src/repositories/crm-report-lookup.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { assertModuleMember } from '../authz'
import { CrmReportRunService } from '../crm-report-run.service'

const run = vi.fn()
const filters = { campaignIds: ['c1'], teamIds: [], productIds: [] }
const report = (rows: unknown[], extra: Record<string, unknown> = {}) =>
  ({ rows, filters: { ...filters, ...extra } }) as never

describe('CrmReportRunService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(assertModuleMember).mockResolvedValue(ok({} as never))
    vi.mocked(findCrmReport).mockReturnValue({ run } as never)
    vi.mocked(parseReportFilters).mockReturnValue(ok(filters) as never)
    run.mockResolvedValue(ok(report([1])))
  })

  describe('run', () => {
    it('rejects unauthorized actors', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await CrmReportRunService.run('u', 'w', 'k', {}), 'FORBIDDEN')
    })

    it('fails for an unknown report', async () => {
      vi.mocked(findCrmReport).mockReturnValue(undefined as never)
      expectErr(
        await CrmReportRunService.run('u', 'w', 'k', {}),
        'CRM_REPORT_NOT_FOUND',
      )
    })

    it('propagates invalid filters', async () => {
      vi.mocked(parseReportFilters).mockReturnValue(
        err(validationError('bad')) as never,
      )
      expectErr(
        await CrmReportRunService.run('u', 'w', 'k', {}),
        'VALIDATION_ERROR',
      )
    })

    it('runs the report with the parsed filters', async () => {
      const result = expectOk(await CrmReportRunService.run('u', 'w', 'k', {}))
      expect(result.rows).toEqual([1])
      expect(run).toHaveBeenCalledWith('w', 'u', filters)
    })
  })

  describe('export', () => {
    beforeEach(() => {
      vi.mocked(CrmReportLookupRepository.names).mockResolvedValue(
        ok({ c1: 'Campanha' }),
      )
      vi.mocked(exportReport).mockResolvedValue({ name: 'f.csv' } as never)
    })

    it('propagates a run failure', async () => {
      run.mockResolvedValue(err(databaseError('x')))
      expectErr(
        await CrmReportRunService.export('u', 'w', 'k', {}, 'csv'),
        'DATABASE_ERROR',
      )
    })

    it('refuses results over the row cap and audits it', async () => {
      run.mockResolvedValue(ok(report([1, 2])))
      expectErr(
        await CrmReportRunService.export('u', 'w', 'k', {}, 'pdf'),
        'CRM_REPORT_TOO_LARGE',
      )
      expect(auditMutation).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failure', reason: 'too_large' }),
      )
      expect(exportReport).not.toHaveBeenCalled()
    })

    it('exports with the looked up names', async () => {
      const file = expectOk(
        await CrmReportRunService.export('u', 'w', 'k', {}, 'csv'),
      )
      expect(file).toEqual({ name: 'f.csv' })
      expect(exportReport).toHaveBeenCalledWith(expect.anything(), 'csv', {
        names: { c1: 'Campanha' },
      })
      expect(
        MembershipRepository.listWithUserByWorkspace,
      ).not.toHaveBeenCalled()
      expect(auditMutation).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'export', targetId: 'k' }),
      )
    })

    it('adds member names, falling back to the e-mail', async () => {
      run.mockResolvedValue(ok(report([1], { userIds: ['a', 'b'] })))
      vi.mocked(MembershipRepository.listWithUserByWorkspace).mockResolvedValue(
        ok([
          { user: { id: 'a', name: 'Ana', email: 'a@x.com' } },
          { user: { id: 'b', name: '', email: 'b@x.com' } },
        ]) as never,
      )
      await CrmReportRunService.export('u', 'w', 'k', {}, 'csv')
      expect(exportReport).toHaveBeenCalledWith(expect.anything(), 'csv', {
        names: { c1: 'Campanha', a: 'Ana', b: 'b@x.com' },
      })
    })

    it('ignores failing lookups', async () => {
      run.mockResolvedValue(ok(report([1], { userIds: ['a'] })))
      vi.mocked(CrmReportLookupRepository.names).mockResolvedValue(
        err(databaseError('x')),
      )
      vi.mocked(MembershipRepository.listWithUserByWorkspace).mockResolvedValue(
        err(databaseError('x')),
      )
      expectOk(await CrmReportRunService.export('u', 'w', 'k', {}, 'csv'))
      expect(exportReport).toHaveBeenCalledWith(expect.anything(), 'csv', {
        names: {},
      })
    })
  })
})
