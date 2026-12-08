import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { conflict, databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/lib/axiom/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))
vi.mock('@/src/repositories/crm-report-entry.repository')
vi.mock('@/src/repositories/workspace-module-access.repository')

import { logger } from '@/lib/axiom/logger'
import { CrmReportEntryRepository } from '@/src/repositories/crm-report-entry.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import {
  DEFAULT_CRM_REPORT_ENTRIES,
  provisionCrmReports,
  provisionCrmReportsIfCrmEnabled,
} from '../crm-report-provision.service'

const entries = vi.mocked(CrmReportEntryRepository)
const access = vi.mocked(WorkspaceModuleAccessRepository)

function stored(reportKey: string) {
  return { id: `e-${reportKey}`, reportKey } as never
}

beforeEach(() => {
  vi.clearAllMocks()
  entries.findSystem.mockResolvedValue(ok(null))
  entries.create.mockImplementation(async (data) =>
    ok({ id: `e-${data.reportKey}`, ...data } as never),
  )
})

describe('provisionCrmReports()', () => {
  it('declares the two default entries', () => {
    expect(DEFAULT_CRM_REPORT_ENTRIES.map((e) => e.name)).toEqual([
      'Campanhas',
      'Desempenho comercial',
    ])
  })

  it('creates both system entries as default and undeletable', async () => {
    const value = expectOk(await provisionCrmReports('ws1'))
    expect(value.created).toEqual(['campaigns', 'sales-performance'])
    expect(entries.create).toHaveBeenCalledTimes(2)
    expect(entries.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        workspaceId: 'ws1',
        reportKey: 'campaigns',
        name: 'Campanhas',
        isDefault: true,
        isSystem: true,
        position: 0,
        createdById: null,
      }),
    )
    expect(entries.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        reportKey: 'sales-performance',
        name: 'Desempenho comercial',
        position: 1,
      }),
    )
  })

  it('is idempotent: existing entries are left alone', async () => {
    entries.findSystem.mockImplementation(async (_ws, key) =>
      ok(stored(key)),
    )
    const value = expectOk(await provisionCrmReports('ws1'))
    expect(value.created).toEqual([])
    expect(entries.create).not.toHaveBeenCalled()
  })

  it('creates only what is missing', async () => {
    entries.findSystem.mockImplementation(async (_ws, key) =>
      ok(key === 'campaigns' ? stored(key) : null),
    )
    const value = expectOk(await provisionCrmReports('ws1'))
    expect(value.created).toEqual(['sales-performance'])
  })

  it('converges when a concurrent call created the entry first', async () => {
    entries.create.mockResolvedValue(err(conflict('exists')))
    const value = expectOk(await provisionCrmReports('ws1'))
    expect(value.created).toEqual([])
    expect(entries.create).toHaveBeenCalledTimes(2)
  })

  it('stops on a real database failure', async () => {
    entries.create.mockResolvedValue(err(databaseError('boom')))
    expectErr(await provisionCrmReports('ws1'), 'DATABASE_ERROR')
    expect(entries.create).toHaveBeenCalledTimes(1)
  })

  it('propagates a lookup failure', async () => {
    entries.findSystem.mockResolvedValue(err(databaseError('boom')))
    expectErr(await provisionCrmReports('ws1'), 'DATABASE_ERROR')
    expect(entries.create).not.toHaveBeenCalled()
  })
})

describe('provisionCrmReportsIfCrmEnabled()', () => {
  it('provisions when the CRM is on', async () => {
    access.isEnabled.mockResolvedValue(ok(true))
    await provisionCrmReportsIfCrmEnabled('ws1')
    expect(access.isEnabled).toHaveBeenCalledWith('ws1', 'CRM')
    expect(entries.create).toHaveBeenCalledTimes(2)
  })

  it('does nothing when the CRM is off or the check fails', async () => {
    access.isEnabled.mockResolvedValue(ok(false))
    await provisionCrmReportsIfCrmEnabled('ws1')
    access.isEnabled.mockResolvedValue(err(databaseError('boom')))
    await provisionCrmReportsIfCrmEnabled('ws1')
    expect(entries.create).not.toHaveBeenCalled()
  })

  it('logs and swallows a provisioning failure', async () => {
    access.isEnabled.mockResolvedValue(ok(true))
    entries.findSystem.mockResolvedValue(err(databaseError('boom')))
    await expect(provisionCrmReportsIfCrmEnabled('ws1')).resolves.toBe(
      undefined,
    )
    expect(logger.error).toHaveBeenCalledWith(
      'workspace.crm_reports_provision_failed',
      expect.objectContaining({ workspaceId: 'ws1' }),
    )
  })
})
