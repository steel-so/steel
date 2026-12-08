import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeUser } from '@/src/__tests__/factories/user.factory'
import { createFakeWorkspaceModuleAccess } from '@/src/__tests__/factories/workspace-module-access.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/lib/axiom/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))
vi.mock('@/src/repositories/workspace-module-access.repository')
vi.mock('@/src/repositories/user.repository')
vi.mock('@/src/services/whatsapp-dashboard-seed.service')
vi.mock('@/src/services/crm-pipeline-seed.service')
vi.mock('@/src/services/crm-report-provision.service')
vi.mock('@/src/services/crm-dashboard-provision.service')
vi.mock('@/src/services/sd-seed.service')
vi.mock('@/src/services/sd-dashboard-seed.service')

import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import type { SdSeedSummary } from '@/src/repositories/sd-seed.repository'
import { UserRepository } from '@/src/repositories/user.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { provisionCrmDashboards } from '@/src/services/crm-dashboard-provision.service'
import { CrmPipelineSeedService } from '@/src/services/crm-pipeline-seed.service'
import { provisionCrmReports } from '@/src/services/crm-report-provision.service'
import { SdDashboardSeedService } from '@/src/services/sd-dashboard-seed.service'
import { SdSeedService } from '@/src/services/sd-seed.service'
import { WhatsAppDashboardSeedService } from '@/src/services/whatsapp-dashboard-seed.service'
import { WorkspaceModuleAccessService } from '../workspace-module-access.service'

const mockedRepo = vi.mocked(WorkspaceModuleAccessRepository)
const mockedUserRepo = vi.mocked(UserRepository)
const mockedSeedService = vi.mocked(WhatsAppDashboardSeedService)
const mockedPipelineSeedService = vi.mocked(CrmPipelineSeedService)
const mockedSdSeedService = vi.mocked(SdSeedService)
const mockedSdDashboardSeed = vi.mocked(SdDashboardSeedService)
const mockedProvisionReports = vi.mocked(provisionCrmReports)
const mockedProvisionDashboards = vi.mocked(provisionCrmDashboards)

beforeEach(() => {
  mockedProvisionReports.mockReset()
  mockedProvisionReports.mockResolvedValue(ok({ created: [] }))
  mockedProvisionDashboards.mockReset()
  mockedProvisionDashboards.mockResolvedValue(ok({ created: [] }))
})

const platformAdmin = createFakeUser({
  isPlatformAdmin: true,
  email: 'admin@stratustelecom.com.br',
})
const regularUser = createFakeUser({
  isPlatformAdmin: false,
  email: 'user@example.com',
})

describe('WorkspaceModuleAccessService', () => {
  describe('list()', () => {
    it('should deny a non-platform-admin actor', async () => {
      mockedUserRepo.findById.mockResolvedValue(ok(regularUser))

      expectErr(
        await WorkspaceModuleAccessService.list(regularUser.id, 'ws1'),
        'FORBIDDEN',
      )
      expect(mockedRepo.listByWorkspace).not.toHaveBeenCalled()
    })

    it('should fill in modules that were never granted', async () => {
      mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
      mockedRepo.listByWorkspace.mockResolvedValue(
        ok([
          createFakeWorkspaceModuleAccess({
            module: 'CRM',
            enabled: true,
            grantedById: platformAdmin.id,
          }),
        ]),
      )

      const result = await WorkspaceModuleAccessService.list(
        platformAdmin.id,
        'ws1',
      )

      const summary = expectOk(result)
      expect(summary).toHaveLength(3)
      const crm = summary.find((s) => s.module === 'CRM')
      const serviceDesk = summary.find((s) => s.module === 'SERVICE_DESK')
      expect(crm?.enabled).toBe(true)
      expect(serviceDesk).toEqual({
        module: 'SERVICE_DESK',
        enabled: false,
        grantedById: null,
        updatedAt: null,
      })
    })
  })

  describe('setEnabled()', () => {
    it('should deny a non-platform-admin actor', async () => {
      mockedUserRepo.findById.mockResolvedValue(ok(regularUser))

      expectErr(
        await WorkspaceModuleAccessService.setEnabled(
          regularUser.id,
          'ws1',
          'CRM',
          true,
        ),
        'FORBIDDEN',
      )
      expect(mockedRepo.upsert).not.toHaveBeenCalled()
    })

    it('should upsert access attributing grantedById to the acting admin', async () => {
      mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
      mockedRepo.upsert.mockResolvedValue(
        ok(
          createFakeWorkspaceModuleAccess({
            workspaceId: 'ws1',
            module: 'COMMUNICATION',
            enabled: true,
            grantedById: platformAdmin.id,
          }),
        ),
      )
      mockedSeedService.seedDefaults.mockResolvedValue(ok(undefined))

      const result = await WorkspaceModuleAccessService.setEnabled(
        platformAdmin.id,
        'ws1',
        'COMMUNICATION',
        true,
      )

      const dto = expectOk(result)
      expect(dto.enabled).toBe(true)
      expect(mockedRepo.upsert).toHaveBeenCalledWith(
        'ws1',
        'COMMUNICATION',
        true,
        platformAdmin.id,
      )
    })

    it('should seed the default WhatsApp dashboards/reports when granting COMMUNICATION', async () => {
      mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
      mockedRepo.upsert.mockResolvedValue(
        ok(
          createFakeWorkspaceModuleAccess({
            workspaceId: 'ws1',
            module: 'COMMUNICATION',
            enabled: true,
            grantedById: platformAdmin.id,
          }),
        ),
      )
      mockedSeedService.seedDefaults.mockResolvedValue(ok(undefined))

      await WorkspaceModuleAccessService.setEnabled(
        platformAdmin.id,
        'ws1',
        'COMMUNICATION',
        true,
      )

      expect(mockedSeedService.seedDefaults).toHaveBeenCalledWith(
        'ws1',
        platformAdmin.id,
      )
    })

    it('should not seed defaults when revoking COMMUNICATION', async () => {
      mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
      mockedRepo.upsert.mockResolvedValue(
        ok(
          createFakeWorkspaceModuleAccess({
            workspaceId: 'ws1',
            module: 'COMMUNICATION',
            enabled: false,
            grantedById: platformAdmin.id,
          }),
        ),
      )

      await WorkspaceModuleAccessService.setEnabled(
        platformAdmin.id,
        'ws1',
        'COMMUNICATION',
        false,
      )

      expect(mockedSeedService.seedDefaults).not.toHaveBeenCalled()
    })

    it('should not seed WhatsApp defaults when granting a non-COMMUNICATION module', async () => {
      mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
      mockedRepo.upsert.mockResolvedValue(
        ok(
          createFakeWorkspaceModuleAccess({
            workspaceId: 'ws1',
            module: 'CRM',
            enabled: true,
            grantedById: platformAdmin.id,
          }),
        ),
      )
      mockedPipelineSeedService.seedDefaultPipeline.mockResolvedValue(
        ok(undefined),
      )

      await WorkspaceModuleAccessService.setEnabled(
        platformAdmin.id,
        'ws1',
        'CRM',
        true,
      )

      expect(mockedSeedService.seedDefaults).not.toHaveBeenCalled()
    })

    it('should seed the default CRM pipeline when granting CRM', async () => {
      mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
      mockedRepo.upsert.mockResolvedValue(
        ok(
          createFakeWorkspaceModuleAccess({
            workspaceId: 'ws1',
            module: 'CRM',
            enabled: true,
            grantedById: platformAdmin.id,
          }),
        ),
      )
      mockedPipelineSeedService.seedDefaultPipeline.mockResolvedValue(
        ok(undefined),
      )

      await WorkspaceModuleAccessService.setEnabled(
        platformAdmin.id,
        'ws1',
        'CRM',
        true,
      )

      expect(
        mockedPipelineSeedService.seedDefaultPipeline,
      ).toHaveBeenCalledWith('ws1', platformAdmin.id)
    })

    it('should not seed the default CRM pipeline when granting COMMUNICATION', async () => {
      mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
      mockedRepo.upsert.mockResolvedValue(
        ok(
          createFakeWorkspaceModuleAccess({
            workspaceId: 'ws1',
            module: 'COMMUNICATION',
            enabled: true,
            grantedById: platformAdmin.id,
          }),
        ),
      )
      mockedSeedService.seedDefaults.mockResolvedValue(ok(undefined))

      await WorkspaceModuleAccessService.setEnabled(
        platformAdmin.id,
        'ws1',
        'COMMUNICATION',
        true,
      )

      expect(
        mockedPipelineSeedService.seedDefaultPipeline,
      ).not.toHaveBeenCalled()
    })

    it('should still return ok when seeding defaults fails', async () => {
      mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
      mockedRepo.upsert.mockResolvedValue(
        ok(
          createFakeWorkspaceModuleAccess({
            workspaceId: 'ws1',
            module: 'COMMUNICATION',
            enabled: true,
            grantedById: platformAdmin.id,
          }),
        ),
      )
      mockedSeedService.seedDefaults.mockResolvedValue(
        err(databaseError('boom')),
      )

      const result = await WorkspaceModuleAccessService.setEnabled(
        platformAdmin.id,
        'ws1',
        'COMMUNICATION',
        true,
      )

      // The grant stands, but the seed failure comes back in the DTO: it used
      // to live only in the log and the caller got a clean success.
      expect(expectOk(result).seedWarnings).toEqual([
        expect.stringContaining('painéis e relatórios padrão do WhatsApp'),
      ])
    })

    it('should report no seed warning when every seed succeeds', async () => {
      mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
      mockedRepo.upsert.mockResolvedValue(
        ok(
          createFakeWorkspaceModuleAccess({
            workspaceId: 'ws1',
            module: 'COMMUNICATION',
            enabled: true,
            grantedById: platformAdmin.id,
          }),
        ),
      )
      mockedSeedService.seedDefaults.mockResolvedValue(ok(undefined))

      expect(
        expectOk(
          await WorkspaceModuleAccessService.setEnabled(
            platformAdmin.id,
            'ws1',
            'COMMUNICATION',
            true,
          ),
        ).seedWarnings,
      ).toEqual([])
    })
  })

  describe('isModuleEnabled()', () => {
    it('should not require platform admin (internal gating check)', async () => {
      mockedRepo.isEnabled.mockResolvedValue(ok(true))

      const result = await WorkspaceModuleAccessService.isModuleEnabled(
        'ws1',
        'CRM',
      )

      expect(expectOk(result)).toBe(true)
      expect(mockedUserRepo.findById).not.toHaveBeenCalled()
    })
  })
})

describe('WorkspaceModuleAccessService failure paths', () => {
  it('list() should propagate a repository failure', async () => {
    mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
    mockedRepo.listByWorkspace.mockResolvedValue(err(databaseError()))

    expectErr(
      await WorkspaceModuleAccessService.list(platformAdmin.id, 'ws1'),
      'DATABASE_ERROR',
    )
  })

  it.each([
    [true, 'grant'],
    [false, 'revoke'],
  ])(
    'setEnabled(%s) should audit a failed %s and propagate it',
    async (enabled, action) => {
      mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
      mockedRepo.upsert.mockResolvedValue(err(databaseError()))

      expectErr(
        await WorkspaceModuleAccessService.setEnabled(
          platformAdmin.id,
          'ws1',
          'CRM',
          enabled,
        ),
        'DATABASE_ERROR',
      )
      expect(auditMutation).toHaveBeenCalledWith(
        expect.objectContaining({
          action,
          outcome: 'failure',
          reason: 'DATABASE_ERROR',
        }),
      )
      expect(
        mockedPipelineSeedService.seedDefaultPipeline,
      ).not.toHaveBeenCalled()
    },
  )

  it('setEnabled() should log and still grant CRM when the pipeline seed fails', async () => {
    mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
    mockedRepo.upsert.mockResolvedValue(
      ok(
        createFakeWorkspaceModuleAccess({
          workspaceId: 'ws1',
          module: 'CRM',
          enabled: true,
        }),
      ),
    )
    mockedPipelineSeedService.seedDefaultPipeline.mockResolvedValue(
      err(databaseError('boom')),
    )

    expectOk(
      await WorkspaceModuleAccessService.setEnabled(
        platformAdmin.id,
        'ws1',
        'CRM',
        true,
      ),
    )
    expect(logger.error).toHaveBeenCalledWith(
      'workspace_module_access.seed_default_pipeline_failed',
      expect.objectContaining({ workspaceId: 'ws1' }),
    )
  })

  it('setEnabled() should provision the default CRM reports when granting CRM', async () => {
    mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
    mockedRepo.upsert.mockResolvedValue(
      ok(
        createFakeWorkspaceModuleAccess({
          workspaceId: 'ws1',
          module: 'CRM',
          enabled: true,
        }),
      ),
    )
    mockedPipelineSeedService.seedDefaultPipeline.mockResolvedValue(
      ok(undefined),
    )

    expectOk(
      await WorkspaceModuleAccessService.setEnabled(
        platformAdmin.id,
        'ws1',
        'CRM',
        true,
      ),
    )
    expect(mockedProvisionReports).toHaveBeenCalledWith('ws1')
  })

  it('setEnabled() should still grant CRM and warn when the reports provisioning fails', async () => {
    mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
    mockedRepo.upsert.mockResolvedValue(
      ok(
        createFakeWorkspaceModuleAccess({
          workspaceId: 'ws1',
          module: 'CRM',
          enabled: true,
        }),
      ),
    )
    mockedPipelineSeedService.seedDefaultPipeline.mockResolvedValue(
      ok(undefined),
    )
    mockedProvisionReports.mockResolvedValue(err(databaseError('boom')))

    const value = expectOk(
      await WorkspaceModuleAccessService.setEnabled(
        platformAdmin.id,
        'ws1',
        'CRM',
        true,
      ),
    )
    expect(logger.error).toHaveBeenCalledWith(
      'workspace_module_access.seed_crm_reports_failed',
      expect.objectContaining({ workspaceId: 'ws1' }),
    )
    expect(value.seedWarnings?.join(' ')).toContain('relatórios padrão')
  })

  it('setEnabled() should provision the default CRM dashboards when granting CRM', async () => {
    mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
    mockedRepo.upsert.mockResolvedValue(
      ok(
        createFakeWorkspaceModuleAccess({
          workspaceId: 'ws1',
          module: 'CRM',
          enabled: true,
        }),
      ),
    )
    mockedPipelineSeedService.seedDefaultPipeline.mockResolvedValue(
      ok(undefined),
    )

    expectOk(
      await WorkspaceModuleAccessService.setEnabled(
        platformAdmin.id,
        'ws1',
        'CRM',
        true,
      ),
    )
    expect(mockedProvisionDashboards).toHaveBeenCalledWith('ws1')
  })

  it('setEnabled() should still grant CRM and warn when the dashboards provisioning fails', async () => {
    mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
    mockedRepo.upsert.mockResolvedValue(
      ok(
        createFakeWorkspaceModuleAccess({
          workspaceId: 'ws1',
          module: 'CRM',
          enabled: true,
        }),
      ),
    )
    mockedPipelineSeedService.seedDefaultPipeline.mockResolvedValue(
      ok(undefined),
    )
    mockedProvisionDashboards.mockResolvedValue(err(databaseError('boom')))

    const value = expectOk(
      await WorkspaceModuleAccessService.setEnabled(
        platformAdmin.id,
        'ws1',
        'CRM',
        true,
      ),
    )
    expect(logger.error).toHaveBeenCalledWith(
      'workspace_module_access.seed_crm_dashboards_failed',
      expect.objectContaining({ workspaceId: 'ws1' }),
    )
    expect(value.seedWarnings?.join(' ')).toContain('painéis padrão do CRM')
  })

  it('setEnabled() should not provision CRM reports for other modules or on revoke', async () => {
    mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
    mockedRepo.upsert.mockResolvedValue(
      ok(
        createFakeWorkspaceModuleAccess({
          workspaceId: 'ws1',
          module: 'CRM',
          enabled: false,
        }),
      ),
    )
    await WorkspaceModuleAccessService.setEnabled(
      platformAdmin.id,
      'ws1',
      'CRM',
      false,
    )
    expect(mockedProvisionReports).not.toHaveBeenCalled()
    expect(mockedProvisionDashboards).not.toHaveBeenCalled()
  })

  it('setEnabled() should seed the ServiceDesk ITIL defaults when granting SERVICE_DESK', async () => {
    mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
    mockedRepo.upsert.mockResolvedValue(
      ok(
        createFakeWorkspaceModuleAccess({
          workspaceId: 'ws1',
          module: 'SERVICE_DESK',
          enabled: true,
        }),
      ),
    )
    mockedSdSeedService.seedDefaults.mockResolvedValue(
      ok({ phases: 30 } as SdSeedSummary),
    )
    mockedSdDashboardSeed.seedDefaults.mockResolvedValue(ok({ created: [] }))

    expectOk(
      await WorkspaceModuleAccessService.setEnabled(
        platformAdmin.id,
        'ws1',
        'SERVICE_DESK',
        true,
      ),
    )
    expect(mockedSdSeedService.seedDefaults).toHaveBeenCalledWith(
      'ws1',
      platformAdmin.id,
    )
    expect(mockedSdDashboardSeed.seedDefaults).toHaveBeenCalledWith(
      'ws1',
      platformAdmin.id,
    )
    expect(mockedSeedService.seedDefaults).not.toHaveBeenCalled()
    expect(mockedPipelineSeedService.seedDefaultPipeline).not.toHaveBeenCalled()
  })

  it('setEnabled() should log and still grant SERVICE_DESK when the seed fails', async () => {
    mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
    mockedRepo.upsert.mockResolvedValue(
      ok(
        createFakeWorkspaceModuleAccess({
          workspaceId: 'ws1',
          module: 'SERVICE_DESK',
          enabled: true,
        }),
      ),
    )
    mockedSdSeedService.seedDefaults.mockResolvedValue(
      err(databaseError('boom')),
    )
    mockedSdDashboardSeed.seedDefaults.mockResolvedValue(ok({ created: [] }))

    // ServiceDesk is granted but has no phase at all: the board builds one
    // column per phase, so the warning is the only hint config is missing.
    expect(
      expectOk(
        await WorkspaceModuleAccessService.setEnabled(
          platformAdmin.id,
          'ws1',
          'SERVICE_DESK',
          true,
        ),
      ).seedWarnings,
    ).toEqual([expect.stringContaining('padrões ITIL do ServiceDesk')])
    expect(logger.error).toHaveBeenCalledWith(
      'workspace_module_access.seed_servicedesk_failed',
      expect.objectContaining({ workspaceId: 'ws1' }),
    )
  })

  it('setEnabled() should log and still grant SERVICE_DESK when the dashboard seed fails', async () => {
    mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
    mockedRepo.upsert.mockResolvedValue(
      ok(
        createFakeWorkspaceModuleAccess({
          workspaceId: 'ws1',
          module: 'SERVICE_DESK',
          enabled: true,
        }),
      ),
    )
    mockedSdSeedService.seedDefaults.mockResolvedValue(
      ok({ phases: 30 } as SdSeedSummary),
    )
    mockedSdDashboardSeed.seedDefaults.mockResolvedValue(
      err(databaseError('boom')),
    )

    expectOk(
      await WorkspaceModuleAccessService.setEnabled(
        platformAdmin.id,
        'ws1',
        'SERVICE_DESK',
        true,
      ),
    )
    expect(logger.error).toHaveBeenCalledWith(
      'workspace_module_access.seed_sd_dashboards_failed',
      expect.objectContaining({ workspaceId: 'ws1' }),
    )
  })

  it('setEnabled() should not seed the ServiceDesk when revoking it', async () => {
    mockedUserRepo.findById.mockResolvedValue(ok(platformAdmin))
    mockedRepo.upsert.mockResolvedValue(
      ok(
        createFakeWorkspaceModuleAccess({
          workspaceId: 'ws1',
          module: 'SERVICE_DESK',
          enabled: false,
        }),
      ),
    )

    await WorkspaceModuleAccessService.setEnabled(
      platformAdmin.id,
      'ws1',
      'SERVICE_DESK',
      false,
    )
    expect(mockedSdSeedService.seedDefaults).not.toHaveBeenCalled()
  })
})
