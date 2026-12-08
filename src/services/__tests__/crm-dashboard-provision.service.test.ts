import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmDashboard } from '@/src/__tests__/factories/crm-dashboard.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/lib/axiom/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))
vi.mock('@/src/repositories/crm-dashboard.repository')
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/workspace-module-access.repository')

import { logger } from '@/lib/axiom/logger'
import { CrmDashboardRepository } from '@/src/repositories/crm-dashboard.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import {
  CrmDashboardSettingsSchema,
  widgetConfigSchema,
} from '@/src/schemas/crm-dashboard.schema'
import {
  DEFAULT_CRM_DASHBOARD_KEYS,
  missingCrmDashboardTemplates,
  provisionCrmDashboards,
  provisionCrmDashboardsIfCrmEnabled,
} from '../crm-dashboard-provision.service'
import { SYSTEM_CRM_DASHBOARDS } from '../crm-dashboard-system-templates'

const dashboards = vi.mocked(CrmDashboardRepository)
const members = vi.mocked(MembershipRepository)
const access = vi.mocked(WorkspaceModuleAccessRepository)

function member(userId: string, role: 'OWNER' | 'ADMIN' | 'MEMBER') {
  return {
    ...createFakeMembership({ userId, role }),
    user: { id: userId, name: userId, email: `${userId}@x.com`, image: null },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  dashboards.findByTemplateKey.mockResolvedValue(ok(null))
  dashboards.createWithWidgets.mockImplementation(async (data) =>
    ok(createFakeCrmDashboard({ id: `d-${data.title}`, title: data.title })),
  )
  members.listWithUserByWorkspace.mockResolvedValue(
    ok([member('u-member', 'MEMBER'), member('u-owner', 'OWNER')]),
  )
})

describe('system dashboard templates', () => {
  it('declares Campanhas and Desempenho comercial', () => {
    expect(DEFAULT_CRM_DASHBOARD_KEYS).toEqual([
      'crm-campaigns',
      'crm-sales-performance',
    ])
    expect(SYSTEM_CRM_DASHBOARDS.map((template) => template.title)).toEqual([
      'Campanhas',
      'Desempenho comercial',
    ])
  })

  it('only holds valid settings and widget configs', () => {
    for (const template of SYSTEM_CRM_DASHBOARDS) {
      expect(
        CrmDashboardSettingsSchema.safeParse(template.settings).success,
      ).toBe(true)
      for (const widget of template.widgets) {
        expect(widget.page).toBeLessThan(template.settings.pages.length)
        expect(
          widgetConfigSchema(widget.type).safeParse(widget.config).success,
        ).toBe(true)
      }
    }
  })
})

describe('provisionCrmDashboards()', () => {
  it('creates both dashboards with their widgets, authored by the owner', async () => {
    const value = expectOk(await provisionCrmDashboards('ws1'))

    expect(value.created).toEqual(['crm-campaigns', 'crm-sales-performance'])
    expect(dashboards.createWithWidgets).toHaveBeenCalledTimes(2)
    expect(dashboards.createWithWidgets).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        workspaceId: 'ws1',
        createdById: 'u-owner',
        module: 'CRM',
        title: 'Campanhas',
        settings: expect.objectContaining({ templateKey: 'crm-campaigns' }),
        widgets: expect.arrayContaining([
          expect.objectContaining({ type: 'SALES' }),
        ]),
      }),
    )
    const [, second] = dashboards.createWithWidgets.mock.calls
    expect(second[0].title).toBe('Desempenho comercial')
    expect(second[0].widgets.length).toBeGreaterThan(0)
  })

  it('is idempotent: existing dashboards are left alone', async () => {
    dashboards.findByTemplateKey.mockResolvedValue(ok(createFakeCrmDashboard()))

    const value = expectOk(await provisionCrmDashboards('ws1'))

    expect(value.created).toEqual([])
    expect(dashboards.createWithWidgets).not.toHaveBeenCalled()
    expect(members.listWithUserByWorkspace).not.toHaveBeenCalled()
  })

  it('does not resurrect a soft-deleted dashboard', async () => {
    dashboards.findByTemplateKey.mockResolvedValue(
      ok(createFakeCrmDashboard({ deletedAt: new Date() })),
    )

    const value = expectOk(await provisionCrmDashboards('ws1'))

    expect(value.created).toEqual([])
    expect(dashboards.createWithWidgets).not.toHaveBeenCalled()
  })

  it('creates only what is missing', async () => {
    dashboards.findByTemplateKey.mockImplementation(async (_ws, _m, key) =>
      ok(key === 'crm-campaigns' ? createFakeCrmDashboard() : null),
    )

    const value = expectOk(await provisionCrmDashboards('ws1'))

    expect(value.created).toEqual(['crm-sales-performance'])
  })

  it('falls back to an admin, then to the first member, as the author', async () => {
    members.listWithUserByWorkspace.mockResolvedValue(
      ok([member('u-first', 'MEMBER'), member('u-admin', 'ADMIN')]),
    )
    await provisionCrmDashboards('ws1')
    expect(dashboards.createWithWidgets.mock.calls[0][0].createdById).toBe(
      'u-admin',
    )

    vi.clearAllMocks()
    dashboards.findByTemplateKey.mockResolvedValue(ok(null))
    dashboards.createWithWidgets.mockResolvedValue(ok(createFakeCrmDashboard()))
    members.listWithUserByWorkspace.mockResolvedValue(
      ok([member('u-first', 'MEMBER')]),
    )
    await provisionCrmDashboards('ws1')
    expect(dashboards.createWithWidgets.mock.calls[0][0].createdById).toBe(
      'u-first',
    )
  })

  it('creates nothing in a workspace without members', async () => {
    members.listWithUserByWorkspace.mockResolvedValue(ok([]))

    const value = expectOk(await provisionCrmDashboards('ws1'))

    expect(value.created).toEqual([])
    expect(dashboards.createWithWidgets).not.toHaveBeenCalled()
  })

  it('propagates lookup and write failures', async () => {
    dashboards.findByTemplateKey.mockResolvedValue(err(databaseError('boom')))
    expectErr(await provisionCrmDashboards('ws1'))

    dashboards.findByTemplateKey.mockResolvedValue(ok(null))
    members.listWithUserByWorkspace.mockResolvedValue(err(databaseError('x')))
    expectErr(await provisionCrmDashboards('ws1'))

    members.listWithUserByWorkspace.mockResolvedValue(
      ok([member('u-owner', 'OWNER')]),
    )
    dashboards.createWithWidgets.mockResolvedValue(err(databaseError('y')))
    expectErr(await provisionCrmDashboards('ws1'))
  })
})

describe('missingCrmDashboardTemplates()', () => {
  it('lists the templates without a dashboard', async () => {
    dashboards.findByTemplateKey.mockImplementation(async (_ws, _m, key) =>
      ok(key === 'crm-campaigns' ? createFakeCrmDashboard() : null),
    )

    const value = expectOk(await missingCrmDashboardTemplates('ws1'))

    expect(value.map((template) => template.templateKey)).toEqual([
      'crm-sales-performance',
    ])
  })
})

describe('provisionCrmDashboardsIfCrmEnabled()', () => {
  it('provisions when the CRM is enabled', async () => {
    access.isEnabled.mockResolvedValue(ok(true))

    await provisionCrmDashboardsIfCrmEnabled('ws1')

    expect(dashboards.createWithWidgets).toHaveBeenCalledTimes(2)
  })

  it('does nothing when the CRM is off or the check fails', async () => {
    access.isEnabled.mockResolvedValue(ok(false))
    await provisionCrmDashboardsIfCrmEnabled('ws1')
    access.isEnabled.mockResolvedValue(err(databaseError('boom')))
    await provisionCrmDashboardsIfCrmEnabled('ws1')

    expect(dashboards.createWithWidgets).not.toHaveBeenCalled()
  })

  it('logs and swallows a provisioning failure', async () => {
    access.isEnabled.mockResolvedValue(ok(true))
    dashboards.findByTemplateKey.mockResolvedValue(err(databaseError('boom')))

    await provisionCrmDashboardsIfCrmEnabled('ws1')

    expect(logger.error).toHaveBeenCalledWith(
      'workspace.crm_dashboards_provision_failed',
      expect.objectContaining({ workspaceId: 'ws1' }),
    )
  })
})
