import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-notification-limits.repository')
vi.mock('@/src/repositories/crm-notification-preference.repository')
vi.mock('@/src/repositories/crm-activity.repository')
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('../authz', () => ({
  assertModuleMember: vi.fn(),
  assertModulePrivileged: vi.fn(),
}))

import { auditMutation } from '@/lib/axiom/audit'
import { CRM_NOTIFICATION_KIND_IDS } from '@/src/lib/crm-notification-catalog'
import { CrmActivityRepository } from '@/src/repositories/crm-activity.repository'
import { CrmNotificationLimitsRepository } from '@/src/repositories/crm-notification-limits.repository'
import { CrmNotificationPreferenceRepository } from '@/src/repositories/crm-notification-preference.repository'
import { assertModuleMember, assertModulePrivileged } from '../authz'
import {
  CrmNotificationLimitsService,
  CrmNotificationPreferenceService,
} from '../crm-notification-settings.service'

const limitsRepo = vi.mocked(CrmNotificationLimitsRepository)
const prefRepo = vi.mocked(CrmNotificationPreferenceRepository)
const member = vi.mocked(assertModuleMember)
const privileged = vi.mocked(assertModulePrivileged)
const audit = vi.mocked(auditMutation)

function limitsRow(overrides: Record<string, unknown> = {}) {
  return {
    crmNotificationsEnabled: true,
    disabledNotificationKinds: [] as string[],
    mandatoryNotificationKinds: [] as string[],
    crmNotificationDailyCapPerUser: 50,
    crmNotificationQuietStart: null,
    crmNotificationQuietEnd: null,
    notifyManagersOnStageAuto: false,
    proposalPendingDays: 3,
    updatedAt: new Date('2026-12-08T12:00:00Z'),
    ...overrides,
  }
}

const FORBIDDEN = { code: 'FORBIDDEN' as const, message: 'no' }

beforeEach(() => {
  vi.clearAllMocks()
  member.mockResolvedValue(ok({} as never))
  privileged.mockResolvedValue(ok({} as never))
  limitsRepo.find.mockResolvedValue(ok(null))
  limitsRepo.upsert.mockResolvedValue(ok(limitsRow()))
  prefRepo.listByUser.mockResolvedValue(ok([]))
  prefRepo.upsertMany.mockResolvedValue(ok(1))
})

describe('CrmNotificationPreferenceService.list', () => {
  it('should list every catalog kind with the defaults', async () => {
    const items = expectOk(
      await CrmNotificationPreferenceService.list('u1', 'ws1'),
    )

    expect(items.map((item) => item.kind)).toEqual([
      ...CRM_NOTIFICATION_KIND_IDS,
    ])
    expect(items.every((item) => item.inApp)).toBe(true)
    expect(items.some((item) => item.mandatory)).toBe(false)
    expect(items.find((item) => item.kind === 'SALE_WON')?.email).toBe(true)
    expect(items.find((item) => item.kind === 'LEAD_ASSIGNED')?.email).toBe(
      false,
    )
  })

  it('should apply the saved choices and the manager flags', async () => {
    prefRepo.listByUser.mockResolvedValue(
      ok([
        {
          id: 'p1',
          userId: 'u1',
          workspaceId: 'ws1',
          kind: 'LEAD_REPLIED',
          inApp: false,
          email: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: 'p2',
          userId: 'u1',
          workspaceId: 'ws1',
          kind: 'SALE_WON',
          inApp: false,
          email: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]),
    )
    limitsRepo.find.mockResolvedValue(
      ok(
        limitsRow({
          mandatoryNotificationKinds: ['SALE_WON'],
          disabledNotificationKinds: ['GOAL_REACHED'],
        }),
      ),
    )

    const items = expectOk(
      await CrmNotificationPreferenceService.list('u1', 'ws1'),
    )
    const byKind = new Map(items.map((item) => [item.kind, item]))

    expect(byKind.get('LEAD_REPLIED')).toMatchObject({
      inApp: false,
      email: true,
      mandatory: false,
    })
    expect(byKind.get('SALE_WON')).toMatchObject({
      inApp: true,
      mandatory: true,
    })
    expect(byKind.get('GOAL_REACHED')?.disabledByManager).toBe(true)
  })

  it('should refuse a user outside the CRM', async () => {
    member.mockResolvedValue(err(FORBIDDEN))

    expectErr(await CrmNotificationPreferenceService.list('u1', 'ws1'))
    expect(prefRepo.listByUser).not.toHaveBeenCalled()
  })
})

describe('CrmNotificationPreferenceService.update', () => {
  it('should save the choices and return the refreshed list', async () => {
    const items = expectOk(
      await CrmNotificationPreferenceService.update('u1', 'ws1', {
        preferences: [
          { kind: 'LEAD_REPLIED', inApp: false },
          { kind: 'SALE_WON', email: false },
        ],
      }),
    )

    expect(prefRepo.upsertMany).toHaveBeenCalledWith('ws1', 'u1', [
      { kind: 'LEAD_REPLIED', inApp: false },
      { kind: 'SALE_WON', email: false },
    ])
    expect(items).toHaveLength(CRM_NOTIFICATION_KIND_IDS.length)
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'crm_notification_preference',
        action: 'update',
        actorId: 'u1',
      }),
    )
  })

  it('should merge a kind sent twice, last write winning per field', async () => {
    await CrmNotificationPreferenceService.update('u1', 'ws1', {
      preferences: [
        { kind: 'LEAD_REPLIED', inApp: true },
        { kind: 'LEAD_REPLIED', inApp: false },
        { kind: 'LEAD_REPLIED', email: true },
      ],
    })

    expect(prefRepo.upsertMany).toHaveBeenCalledWith('ws1', 'u1', [
      { kind: 'LEAD_REPLIED', inApp: false, email: true },
    ])
  })

  it('should refuse to mute a mandatory kind and save nothing', async () => {
    limitsRepo.find.mockResolvedValue(
      ok(limitsRow({ mandatoryNotificationKinds: ['SALE_WON'] })),
    )

    const error = expectErr(
      await CrmNotificationPreferenceService.update('u1', 'ws1', {
        preferences: [
          { kind: 'LEAD_REPLIED', inApp: false },
          { kind: 'SALE_WON', inApp: false },
        ],
      }),
    )

    expect(error.code).toBe('VALIDATION_ERROR')
    expect(prefRepo.upsertMany).not.toHaveBeenCalled()
  })

  it('should let the user keep a mandatory kind on and change its e-mail', async () => {
    limitsRepo.find.mockResolvedValue(
      ok(limitsRow({ mandatoryNotificationKinds: ['SALE_WON'] })),
    )

    expectOk(
      await CrmNotificationPreferenceService.update('u1', 'ws1', {
        preferences: [
          { kind: 'SALE_WON', inApp: true },
          { kind: 'SALE_WON', email: false },
        ],
      }),
    )
    expect(prefRepo.upsertMany).toHaveBeenCalled()
  })

  it('should audit a failed save', async () => {
    prefRepo.upsertMany.mockResolvedValue(
      err({ code: 'DATABASE_ERROR' as const, message: 'down' }),
    )

    expectErr(
      await CrmNotificationPreferenceService.update('u1', 'ws1', {
        preferences: [{ kind: 'LEAD_REPLIED', inApp: false }],
      }),
    )
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failure' }),
    )
  })
})

describe('CrmNotificationLimitsService', () => {
  it('should serve the defaults when nothing was saved', async () => {
    const dto = expectOk(await CrmNotificationLimitsService.get('u1', 'ws1'))

    expect(dto).toMatchObject({
      workspaceId: 'ws1',
      crmNotificationsEnabled: true,
      disabledNotificationKinds: [],
      mandatoryNotificationKinds: [],
      crmNotificationDailyCapPerUser: 50,
      crmNotificationQuietStart: null,
      crmNotificationQuietEnd: null,
      isDefault: true,
      updatedAt: null,
    })
  })

  it('should let only a privileged member change the limits', async () => {
    privileged.mockResolvedValue(err(FORBIDDEN))

    const error = expectErr(
      await CrmNotificationLimitsService.update('u1', 'ws1', {
        crmNotificationDailyCapPerUser: 10,
      }),
    )

    expect(error.code).toBe('FORBIDDEN')
    expect(limitsRepo.upsert).not.toHaveBeenCalled()
  })

  it('should save the limits and audit the change', async () => {
    limitsRepo.upsert.mockResolvedValue(
      ok(
        limitsRow({
          crmNotificationDailyCapPerUser: 10,
          crmNotificationQuietStart: '22:00',
          crmNotificationQuietEnd: '07:00',
          mandatoryNotificationKinds: ['SALE_WON'],
        }),
      ),
    )

    const dto = expectOk(
      await CrmNotificationLimitsService.update('u1', 'ws1', {
        crmNotificationDailyCapPerUser: 10,
        crmNotificationQuietStart: '22:00',
        crmNotificationQuietEnd: '07:00',
        mandatoryNotificationKinds: ['SALE_WON', 'SALE_WON'],
      }),
    )

    expect(limitsRepo.upsert).toHaveBeenCalledWith(
      'ws1',
      expect.objectContaining({
        crmNotificationDailyCapPerUser: 10,
        mandatoryNotificationKinds: ['SALE_WON'],
      }),
      'u1',
    )
    expect(dto).toMatchObject({
      crmNotificationDailyCapPerUser: 10,
      crmNotificationQuietStart: '22:00',
      isDefault: false,
    })
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'crm_notification_limits' }),
    )
    expect(vi.mocked(CrmActivityRepository).record).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws1',
        actorUserId: 'u1',
        action: 'UPDATED',
        entity: 'settings',
      }),
    )
  })

  it('should reject marking mandatory a kind that is already disabled', async () => {
    limitsRepo.find.mockResolvedValue(
      ok(limitsRow({ disabledNotificationKinds: ['SALE_WON'] })),
    )

    const error = expectErr(
      await CrmNotificationLimitsService.update('u1', 'ws1', {
        mandatoryNotificationKinds: ['SALE_WON'],
      }),
    )

    expect(error.code).toBe('VALIDATION_ERROR')
    expect(limitsRepo.upsert).not.toHaveBeenCalled()
  })
})
