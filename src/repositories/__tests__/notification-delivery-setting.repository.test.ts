import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { NotificationDeliverySettingRepository } from '../notification-delivery-setting.repository'

describe('NotificationDeliverySettingRepository', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should return null before the user decides', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])

    expect(
      expectOk(
        await NotificationDeliverySettingRepository.find(workspace.id, user.id),
      ),
    ).toBeNull()
  })

  it('should create, then update one row per user and workspace', async () => {
    const [workspace, otherWorkspace, user] = await Promise.all([
      seedWorkspace(),
      seedWorkspace(),
      seedUser(),
    ])

    const created = expectOk(
      await NotificationDeliverySettingRepository.upsert(
        workspace.id,
        user.id,
        {
          browserEnabled: true,
        },
      ),
    )
    expect(created.browserEnabled).toBe(true)

    const updated = expectOk(
      await NotificationDeliverySettingRepository.upsert(
        workspace.id,
        user.id,
        {
          browserEnabled: false,
        },
      ),
    )
    expect(updated.id).toBe(created.id)
    expect(updated.browserEnabled).toBe(false)

    expect(
      expectOk(
        await NotificationDeliverySettingRepository.find(workspace.id, user.id),
      )?.browserEnabled,
    ).toBe(false)
    // Scoped by workspace.
    expect(
      expectOk(
        await NotificationDeliverySettingRepository.find(
          otherWorkspace.id,
          user.id,
        ),
      ),
    ).toBeNull()
  })

  it('should return DATABASE_ERROR on failures', async () => {
    const user = await seedUser()
    expectErr(
      await NotificationDeliverySettingRepository.upsert('missing', user.id, {
        browserEnabled: true,
      }),
      'DATABASE_ERROR',
    )

    vi.spyOn(
      prisma.notificationDeliverySetting,
      'findUnique',
    ).mockRejectedValue(new Error('boom'))
    expectErr(
      await NotificationDeliverySettingRepository.find('w', 'u'),
      'DATABASE_ERROR',
    )
  })
})

describe('NotificationDeliverySettingRepository.listWhatsappTargets()', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should return an empty list without querying when there are no users', async () => {
    const workspace = await seedWorkspace()

    expect(
      expectOk(
        await NotificationDeliverySettingRepository.listWhatsappTargets(
          workspace.id,
          [],
        ),
      ),
    ).toEqual([])
  })

  it('should return only users with WhatsApp enabled, verified and a number', async () => {
    const [workspace, other, ready, unverified, disabled, noNumber, foreign] =
      await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
        seedUser(),
        seedUser(),
        seedUser(),
        seedUser(),
      ])
    const verifiedAt = new Date()
    await prisma.notificationDeliverySetting.createMany({
      data: [
        {
          userId: ready.id,
          workspaceId: workspace.id,
          whatsappEnabled: true,
          whatsappNumber: '5511999990001',
          whatsappVerifiedAt: verifiedAt,
        },
        {
          userId: unverified.id,
          workspaceId: workspace.id,
          whatsappEnabled: true,
          whatsappNumber: '5511999990002',
        },
        {
          userId: disabled.id,
          workspaceId: workspace.id,
          whatsappEnabled: false,
          whatsappNumber: '5511999990003',
          whatsappVerifiedAt: verifiedAt,
        },
        {
          userId: noNumber.id,
          workspaceId: workspace.id,
          whatsappEnabled: true,
          whatsappVerifiedAt: verifiedAt,
        },
        {
          userId: foreign.id,
          workspaceId: other.id,
          whatsappEnabled: true,
          whatsappNumber: '5511999990004',
          whatsappVerifiedAt: verifiedAt,
        },
      ],
    })

    const targets = expectOk(
      await NotificationDeliverySettingRepository.listWhatsappTargets(
        workspace.id,
        [ready.id, unverified.id, disabled.id, noNumber.id, foreign.id],
      ),
    )

    expect(targets).toEqual([{ userId: ready.id, number: '5511999990001' }])
  })

  it('should return DATABASE_ERROR when the database fails', async () => {
    vi.spyOn(
      prisma.notificationDeliverySetting,
      'findMany',
    ).mockRejectedValueOnce(new Error('db down'))

    expectErr(
      await NotificationDeliverySettingRepository.listWhatsappTargets('w', [
        'u',
      ]),
      'DATABASE_ERROR',
    )
  })
})
