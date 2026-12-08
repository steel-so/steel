import { describe, expect, it } from 'vitest'
import {
  addMember,
  authenticatedOwner,
  defaultHeaders,
  getJson,
  patchJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

const path = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/notification-settings`

describe('GET & PATCH /api/workspaces/[id]/crm/notification-settings', () => {
  it('should return 401 via middleware when unauthenticated', async () => {
    const res = await fetch(
      `${BASE_URL}/api/workspaces/some-id/crm/notification-settings`,
      { headers: defaultHeaders },
    )
    expect(res.status).toBe(401)
  })

  it('should serve the defaults and let the owner customize them', async () => {
    const { user, workspace } = await authenticatedOwner()

    const initial = await getJson(path(workspace.id), user.cookie)
    expect(initial.status).toBe(200)
    expect((await initial.json()).data).toMatchObject({
      crmNotificationsEnabled: true,
      disabledNotificationKinds: [],
      mandatoryNotificationKinds: [],
      crmNotificationDailyCapPerUser: 50,
      crmNotificationQuietStart: null,
      crmNotificationQuietEnd: null,
      notifyManagersOnStageAuto: false,
      proposalPendingDays: 3,
      isDefault: true,
    })

    const updated = await patchJson(
      path(workspace.id),
      {
        crmNotificationsEnabled: true,
        disabledNotificationKinds: ['GOAL_REACHED'],
        mandatoryNotificationKinds: ['LEAD_REPLIED', 'SALE_WON'],
        crmNotificationDailyCapPerUser: 10,
        crmNotificationQuietStart: '22:00',
        crmNotificationQuietEnd: '07:00',
        notifyManagersOnStageAuto: true,
        proposalPendingDays: 5,
      },
      user.cookie,
    )
    expect(updated.status).toBe(200)
    expect((await updated.json()).data).toMatchObject({
      disabledNotificationKinds: ['GOAL_REACHED'],
      mandatoryNotificationKinds: ['LEAD_REPLIED', 'SALE_WON'],
      crmNotificationDailyCapPerUser: 10,
      crmNotificationQuietStart: '22:00',
      crmNotificationQuietEnd: '07:00',
      notifyManagersOnStageAuto: true,
      proposalPendingDays: 5,
      isDefault: false,
    })

    const reread = await getJson(path(workspace.id), user.cookie)
    expect((await reread.json()).data).toMatchObject({
      crmNotificationDailyCapPerUser: 10,
      crmNotificationQuietStart: '22:00',
    })
  })

  it('should let an admin change it and clear the quiet hours as a pair', async () => {
    const { workspace } = await authenticatedOwner()
    const admin = await addMember(workspace.id, 'ADMIN')

    await patchJson(
      path(workspace.id),
      { crmNotificationQuietStart: '22:00', crmNotificationQuietEnd: '07:00' },
      admin.cookie,
    )
    const cleared = await patchJson(
      path(workspace.id),
      { crmNotificationQuietStart: null, crmNotificationQuietEnd: null },
      admin.cookie,
    )
    expect(cleared.status).toBe(200)
    expect((await cleared.json()).data).toMatchObject({
      crmNotificationQuietStart: null,
      crmNotificationQuietEnd: null,
    })
  })

  it('should let a member read but not change the limits', async () => {
    const { workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')

    const read = await getJson(path(workspace.id), member.cookie)
    expect(read.status).toBe(200)

    const write = await patchJson(
      path(workspace.id),
      { crmNotificationDailyCapPerUser: 5 },
      member.cookie,
    )
    expect(write.status).toBe(403)
  })

  it('should reject invalid values', async () => {
    const { user, workspace } = await authenticatedOwner()

    for (const body of [
      {},
      { crmNotificationDailyCapPerUser: 0 },
      { crmNotificationDailyCapPerUser: 5000 },
      { proposalPendingDays: 0 },
      { crmNotificationQuietStart: '22:00' },
      { crmNotificationQuietStart: '25:00', crmNotificationQuietEnd: '07:00' },
      { mandatoryNotificationKinds: ['NOT_A_KIND'] },
      {
        disabledNotificationKinds: ['SALE_WON'],
        mandatoryNotificationKinds: ['SALE_WON'],
      },
    ]) {
      const res = await patchJson(path(workspace.id), body, user.cookie)
      expect(res.status, JSON.stringify(body)).toBe(422)
    }
  })

  it('should refuse to mark mandatory a kind that is already off', async () => {
    const { user, workspace } = await authenticatedOwner()
    await patchJson(
      path(workspace.id),
      { disabledNotificationKinds: ['SALE_WON'] },
      user.cookie,
    )

    const res = await patchJson(
      path(workspace.id),
      { mandatoryNotificationKinds: ['SALE_WON'] },
      user.cookie,
    )
    expect(res.status).toBe(422)
  })
})
