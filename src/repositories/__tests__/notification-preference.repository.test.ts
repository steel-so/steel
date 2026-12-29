import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { NotificationPreferenceRepository } from '../notification-preference.repository'

describe('NotificationPreferenceRepository', () => {
  it('should upsert, list and resolve muted users per workspace and kind', async () => {
    const [workspace, other, alice, bob] = await Promise.all([
      seedWorkspace(),
      seedWorkspace(),
      seedUser(),
      seedUser(),
    ])

    expect(
      expectOk(
        await NotificationPreferenceRepository.upsertMany(
          workspace.id,
          alice.id,
          [
            { kind: 'CRM_TASK_DUE', inApp: false },
            { kind: 'MEMBER_JOINED', inApp: true },
          ],
        ),
      ),
    ).toBe(2)
    // Same kind again: updates the row instead of duplicating it.
    expectOk(
      await NotificationPreferenceRepository.upsertMany(
        workspace.id,
        alice.id,
        [{ kind: 'MEMBER_JOINED', inApp: false }],
      ),
    )
    // Bob muted the same kind, but in another workspace.
    expectOk(
      await NotificationPreferenceRepository.upsertMany(other.id, bob.id, [
        { kind: 'CRM_TASK_DUE', inApp: false },
      ]),
    )

    const rows = expectOk(
      await NotificationPreferenceRepository.listByUser(workspace.id, alice.id),
    )
    expect(rows.map((r) => [r.kind, r.inApp])).toEqual([
      ['CRM_TASK_DUE', false],
      ['MEMBER_JOINED', false],
    ])

    expect(
      expectOk(
        await NotificationPreferenceRepository.listMutedUserIds(
          workspace.id,
          'CRM_TASK_DUE',
          [alice.id, bob.id],
        ),
      ),
    ).toEqual([alice.id])
    expect(
      expectOk(
        await NotificationPreferenceRepository.listMutedUserIds(
          workspace.id,
          'CRM_DEAL_CLOSED',
          [alice.id],
        ),
      ),
    ).toEqual([])
  })
})

describe('NotificationPreferenceRepository.listWhatsappChoices()', () => {
  it('should map each user to the explicit WhatsApp choice, null meaning the default', async () => {
    const [workspace, other, alice, bob, carol] = await Promise.all([
      seedWorkspace(),
      seedWorkspace(),
      seedUser(),
      seedUser(),
      seedUser(),
    ])
    await prisma.notificationPreference.createMany({
      data: [
        {
          userId: alice.id,
          workspaceId: workspace.id,
          kind: 'CRM_TASK_DUE',
          whatsapp: true,
        },
        {
          userId: bob.id,
          workspaceId: workspace.id,
          kind: 'CRM_TASK_DUE',
          whatsapp: null,
        },
        {
          userId: alice.id,
          workspaceId: workspace.id,
          kind: 'MEMBER_JOINED',
          whatsapp: false,
        },
        {
          userId: carol.id,
          workspaceId: other.id,
          kind: 'CRM_TASK_DUE',
          whatsapp: true,
        },
      ],
    })

    const result = expectOk(
      await NotificationPreferenceRepository.listWhatsappChoices(
        workspace.id,
        'CRM_TASK_DUE',
        [alice.id, bob.id, carol.id],
      ),
    )

    expect(result.get(alice.id)).toBe(true)
    expect(result.get(bob.id)).toBeNull()
    expect(result.has(carol.id)).toBe(false)
    expect(result.size).toBe(2)
  })
})
