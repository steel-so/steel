import { describe, expect, it } from 'vitest'
import {
  addMember,
  authenticatedOwner,
  createAuthenticatedUser,
  defaultHeaders,
  getJson,
  patchJson,
  putJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import { CRM_NOTIFICATION_KIND_IDS } from '@/src/lib/crm-notification-catalog'

type Pref = {
  kind: string
  inApp: boolean
  email: boolean
  mandatory: boolean
  disabledByManager: boolean
}

const prefsPath = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/notification-preferences`
const settingsPath = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/notification-settings`

async function listPrefs(workspaceId: string, cookie: string) {
  const res = await getJson(prefsPath(workspaceId), cookie)
  expect(res.status).toBe(200)
  return (await res.json()).data as Pref[]
}

describe('GET /api/workspaces/[id]/crm/notification-preferences', () => {
  it('should return 401 via middleware when unauthenticated', async () => {
    const res = await fetch(
      `${BASE_URL}/api/workspaces/some-id/crm/notification-preferences`,
      { headers: defaultHeaders },
    )
    expect(res.status).toBe(401)
  })

  it('should return 403 when the user is not a workspace member', async () => {
    const { workspace } = await authenticatedOwner()
    const stranger = await createAuthenticatedUser()

    const res = await getJson(prefsPath(workspace.id), stranger.cookie)
    expect(res.status).toBe(403)
  })

  it('should list every catalog kind with the defaults', async () => {
    const { user, workspace } = await authenticatedOwner()

    const items = await listPrefs(workspace.id, user.cookie)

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
})

describe('PUT /api/workspaces/[id]/crm/notification-preferences', () => {
  it('should round-trip the in-app and e-mail choices per user', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')

    const saved = await putJson(
      prefsPath(workspace.id),
      {
        preferences: [
          { kind: 'LEAD_REPLIED', inApp: false },
          { kind: 'SALE_WON', email: false },
        ],
      },
      member.cookie,
    )
    expect(saved.status).toBe(200)
    const items = (await saved.json()).data as Pref[]
    expect(items.find((i) => i.kind === 'LEAD_REPLIED')?.inApp).toBe(false)
    expect(items.find((i) => i.kind === 'SALE_WON')?.email).toBe(false)

    const again = await listPrefs(workspace.id, member.cookie)
    expect(again.find((i) => i.kind === 'LEAD_REPLIED')?.inApp).toBe(false)

    // The choice is personal: the owner still has the defaults.
    const owner = await listPrefs(workspace.id, user.cookie)
    expect(owner.find((i) => i.kind === 'LEAD_REPLIED')?.inApp).toBe(true)
    expect(owner.find((i) => i.kind === 'SALE_WON')?.email).toBe(true)
  })

  it('should reject an unknown kind and an empty item', async () => {
    const { user, workspace } = await authenticatedOwner()

    const unknown = await putJson(
      prefsPath(workspace.id),
      { preferences: [{ kind: 'CRM_LEAD_ASSIGNED', inApp: false }] },
      user.cookie,
    )
    expect(unknown.status).toBe(422)

    const empty = await putJson(
      prefsPath(workspace.id),
      { preferences: [{ kind: 'SALE_WON' }] },
      user.cookie,
    )
    expect(empty.status).toBe(422)
  })

  it('should not let a user mute a kind the manager marked mandatory', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')

    const marked = await patchJson(
      settingsPath(workspace.id),
      { mandatoryNotificationKinds: ['LEAD_REPLIED'] },
      user.cookie,
    )
    expect(marked.status).toBe(200)

    const muted = await putJson(
      prefsPath(workspace.id),
      {
        preferences: [
          { kind: 'LEAD_ASSIGNED', inApp: false },
          { kind: 'LEAD_REPLIED', inApp: false },
        ],
      },
      member.cookie,
    )
    expect(muted.status).toBe(422)

    // Nothing in the refused request was saved, not even the allowed kind.
    const items = await listPrefs(workspace.id, member.cookie)
    expect(items.find((i) => i.kind === 'LEAD_ASSIGNED')?.inApp).toBe(true)
    const mandatory = items.find((i) => i.kind === 'LEAD_REPLIED')
    expect(mandatory?.mandatory).toBe(true)
    expect(mandatory?.inApp).toBe(true)

    // The e-mail of a mandatory kind is still the user's call.
    const email = await putJson(
      prefsPath(workspace.id),
      { preferences: [{ kind: 'LEAD_REPLIED', email: true }] },
      member.cookie,
    )
    expect(email.status).toBe(200)
  })

  it('should keep a mandatory kind on even if it was muted before', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')

    await putJson(
      prefsPath(workspace.id),
      { preferences: [{ kind: 'SALE_WON', inApp: false }] },
      member.cookie,
    )
    await patchJson(
      settingsPath(workspace.id),
      { mandatoryNotificationKinds: ['SALE_WON'] },
      user.cookie,
    )

    const items = await listPrefs(workspace.id, member.cookie)
    expect(items.find((i) => i.kind === 'SALE_WON')).toMatchObject({
      mandatory: true,
      inApp: true,
    })
  })

  it('should flag the kinds the manager turned off', async () => {
    const { user, workspace } = await authenticatedOwner()
    await patchJson(
      settingsPath(workspace.id),
      { disabledNotificationKinds: ['GOAL_REACHED'] },
      user.cookie,
    )

    const items = await listPrefs(workspace.id, user.cookie)
    expect(
      items.find((i) => i.kind === 'GOAL_REACHED')?.disabledByManager,
    ).toBe(true)
    expect(items.find((i) => i.kind === 'SALE_WON')?.disabledByManager).toBe(
      false,
    )
  })
})
