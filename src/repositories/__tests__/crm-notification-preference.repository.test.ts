import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedMembership } from '@/src/__tests__/factories/membership.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmNotificationPreferenceRepository } from '../crm-notification-preference.repository'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('CrmNotificationPreferenceRepository', () => {
  it('should create rows with defaults and only update the sent fields', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    await seedMembership({ userId: user.id, workspaceId: workspace.id })

    expect(
      expectOk(
        await CrmNotificationPreferenceRepository.upsertMany(
          workspace.id,
          user.id,
          [{ kind: 'A' }, { kind: 'B', inApp: false, email: true }],
        ),
      ),
    ).toBe(2)

    let rows = expectOk(
      await CrmNotificationPreferenceRepository.listByUser(
        workspace.id,
        user.id,
      ),
    )
    expect(rows.map((r) => [r.kind, r.inApp, r.email])).toEqual([
      ['A', true, null],
      ['B', false, true],
    ])

    expectOk(
      await CrmNotificationPreferenceRepository.upsertMany(
        workspace.id,
        user.id,
        [
          { kind: 'A', inApp: false },
          { kind: 'B', email: false },
        ],
      ),
    )

    rows = expectOk(
      await CrmNotificationPreferenceRepository.listByUser(
        workspace.id,
        user.id,
      ),
    )
    expect(rows.map((r) => [r.kind, r.inApp, r.email])).toEqual([
      ['A', false, null],
      ['B', false, false],
    ])
  })

  it('should list one kind for a set of users, empty when no users', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    await seedMembership({ userId: user.id, workspaceId: workspace.id })
    expectOk(
      await CrmNotificationPreferenceRepository.upsertMany(
        workspace.id,
        user.id,
        [{ kind: 'A' }, { kind: 'B' }],
      ),
    )

    expect(
      expectOk(
        await CrmNotificationPreferenceRepository.listByKind(
          workspace.id,
          'A',
          [],
        ),
      ),
    ).toEqual([])
    const rows = expectOk(
      await CrmNotificationPreferenceRepository.listByKind(workspace.id, 'A', [
        user.id,
      ]),
    )
    expect(rows.map((r) => r.kind)).toEqual(['A'])
  })

  it('should return DATABASE_ERROR when a query throws', async () => {
    vi.spyOn(prisma.crmNotificationPreference, 'findMany').mockRejectedValue(
      new Error('boom'),
    )
    vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('boom'))

    expectErr(
      await CrmNotificationPreferenceRepository.listByUser('w', 'u'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmNotificationPreferenceRepository.listByKind('w', 'k', ['u']),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmNotificationPreferenceRepository.upsertMany('w', 'u', [
        { kind: 'k' },
      ]),
      'DATABASE_ERROR',
    )
  })
})
