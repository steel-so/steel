import { beforeEach, describe, expect, it, vi } from 'vitest'
import { err, ok } from '@/src/lib/result'
import type { IntegrationSnapshot } from '@/src/lib/integrations/registry'

const mocks = vi.hoisted(() => ({
  workspaceIds: vi.fn(),
  listByWorkspace: vi.fn(),
  markAlerted: vi.fn(),
  emitNotification: vi.fn(),
  workspaceAdminIds: vi.fn(),
}))

vi.mock('@/lib/axiom/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/repositories/integration-status.repository', () => ({
  IntegrationStatusRepository: {
    stateKey: (kind: string, id: string) => `${kind}:${id}`,
    workspaceIdsWithIntegrations: mocks.workspaceIds,
    listByWorkspace: mocks.listByWorkspace,
    markAlerted: mocks.markAlerted,
  },
}))
vi.mock('../notification-emitter', () => ({
  emitNotification: mocks.emitNotification,
  workspaceAdminIds: mocks.workspaceAdminIds,
}))

import { IntegrationAlertsService } from '../integration-alerts.service'

const NOW = new Date('2026-12-18T12:00:00.000Z')

function snapshot(
  overrides: Partial<IntegrationSnapshot> = {},
): IntegrationSnapshot {
  return {
    kind: 'SOCIAL',
    id: 'c1',
    workspaceId: 'ws-1',
    provider: 'INSTAGRAM',
    name: '@steel',
    rawStatus: 'EXPIRED',
    statusError: null,
    tokenExpiresAt: null,
    canRefreshToken: false,
    nativeLastSyncAt: null,
    nativeLastAttemptAt: null,
    nativeLastError: null,
    ownerId: 'owner-1',
    manageUrl: '/settings/social',
    ...overrides,
  }
}

function loaded(
  snapshots: IntegrationSnapshot[],
  alertedStatus: string | null = null,
) {
  return ok({
    snapshots,
    states: new Map(
      snapshots.map((s) => [
        `${s.kind}:${s.id}`,
        {
          lastSyncAt: null,
          lastAttemptAt: null,
          lastError: null,
          alertedStatus,
        },
      ]),
    ),
  })
}

describe('IntegrationAlertsService.scan', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.workspaceIds.mockResolvedValue(ok(['ws-1']))
    mocks.markAlerted.mockResolvedValue(ok(undefined))
    mocks.workspaceAdminIds.mockResolvedValue(['admin-1'])
    mocks.emitNotification.mockResolvedValue(2)
  })

  it('notifies admins and the owner once and stores the alerted state', async () => {
    mocks.listByWorkspace.mockResolvedValue(loaded([snapshot()]))

    const result = await IntegrationAlertsService.scan(NOW)

    expect(result).toEqual(ok({ workspaces: 1, notified: 1, cleared: 0 }))
    expect(mocks.emitNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws-1',
        recipients: ['admin-1', 'owner-1'],
        kind: 'INTEGRATION_ALERT',
        path: '/settings/integrations',
      }),
    )
    expect(mocks.markAlerted).toHaveBeenCalledWith('SOCIAL', 'c1', 'ERROR', NOW)
  })

  it('does nothing when the alert was already sent', async () => {
    mocks.listByWorkspace.mockResolvedValue(loaded([snapshot()], 'ERROR'))

    const result = await IntegrationAlertsService.scan(NOW)

    expect(result).toEqual(ok({ workspaces: 1, notified: 0, cleared: 0 }))
    expect(mocks.emitNotification).not.toHaveBeenCalled()
    expect(mocks.markAlerted).not.toHaveBeenCalled()
  })

  it('clears the alerted state when the connection recovered', async () => {
    mocks.listByWorkspace.mockResolvedValue(
      loaded([snapshot({ rawStatus: 'CONNECTED' })], 'ERROR'),
    )

    const result = await IntegrationAlertsService.scan(NOW)

    expect(result).toEqual(ok({ workspaces: 1, notified: 0, cleared: 1 }))
    expect(mocks.markAlerted).toHaveBeenCalledWith('SOCIAL', 'c1', null, NOW)
  })

  it('skips a workspace that fails to load and keeps going', async () => {
    mocks.workspaceIds.mockResolvedValue(ok(['ws-bad', 'ws-1']))
    mocks.listByWorkspace
      .mockResolvedValueOnce(
        err({ code: 'DATABASE_ERROR', message: 'boom' } as never),
      )
      .mockResolvedValueOnce(loaded([snapshot()]))

    const result = await IntegrationAlertsService.scan(NOW)

    expect(result).toEqual(ok({ workspaces: 2, notified: 1, cleared: 0 }))
  })
})
