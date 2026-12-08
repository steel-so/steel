import { describe, expect, it, vi } from 'vitest'
import {
  addMember,
  authenticatedOwner,
  getJson,
  patchJson,
  postJson,
  putJson,
} from '@/src/__tests__/helpers/e2e'

type Inbox = {
  unreadCount: number
  items: { kind: string; title: string; href: string | null }[]
}

const api = (workspaceId: string, suffix: string) =>
  `/api/workspaces/${workspaceId}/${suffix}`

async function inbox(
  workspaceId: string,
  cookie: string,
  query = '',
): Promise<Inbox> {
  const res = await getJson(api(workspaceId, `notifications${query}`), cookie)
  expect(res.status).toBe(200)
  return (await res.json()).data as Inbox
}

/** Notices come from fire-and-forget calls: wait for the one that must exist. */
async function waitForKind(
  workspaceId: string,
  cookie: string,
  kind: string,
  count = 1,
): Promise<Inbox> {
  return vi.waitFor(
    async () => {
      const data = await inbox(workspaceId, cookie, `?kind=${kind}`)
      expect(data.items.length).toBeGreaterThanOrEqual(count)
      return data
    },
    { timeout: 15_000, interval: 300 },
  )
}

async function createLead(workspaceId: string, cookie: string, name: string) {
  const res = await postJson(
    api(workspaceId, 'crm/leads'),
    {
      name,
      emails: [`${name.toLowerCase().replace(/\s/g, '.')}@acme.com`],
      source: 'Google Ads',
    },
    cookie,
  )
  expect(res.status).toBe(201)
  return (await res.json()).data as { id: string }
}

/** A workspace has no pipeline until one is created; opportunities need it. */
async function seedPipeline(workspaceId: string, cookie: string) {
  const pipeline = await (
    await postJson(
      api(workspaceId, 'crm/pipelines'),
      { name: 'Vendas' },
      cookie,
    )
  ).json()
  const stage = await postJson(
    api(workspaceId, `crm/pipelines/${pipeline.data.id}/stages`),
    { name: 'Novo' },
    cookie,
  )
  expect(stage.status).toBe(201)
}

async function assignLead(
  workspaceId: string,
  cookie: string,
  leadId: string,
  ownerId: string,
) {
  const res = await patchJson(
    api(workspaceId, `crm/leads/${leadId}`),
    { ownerId },
    cookie,
  )
  expect(res.status).toBe(200)
}

describe('CRM notification catalog (events through the API)', () => {
  it('should notify the new owner when a lead is assigned, with copy and deep link', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')
    const lead = await createLead(workspace.id, user.cookie, 'Jane Doe')

    await assignLead(workspace.id, user.cookie, lead.id, member.id)

    const data = await waitForKind(
      workspace.id,
      member.cookie,
      'CRM_LEAD_ASSIGNED',
    )
    expect(data.items[0].title).toBe('Lead atribuído a você: Jane Doe')
    expect(data.items[0].href).toBe(
      `/${workspace.slug}/crm/leads?record=${lead.id}`,
    )
    // The actor is never notified about their own action.
    expect((await inbox(workspace.id, user.cookie)).unreadCount).toBe(0)
  })

  it('should filter the inbox by CRM kind and by module', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')
    const lead = await createLead(workspace.id, user.cookie, 'Carlos Lima')
    await assignLead(workspace.id, user.cookie, lead.id, member.id)
    await waitForKind(workspace.id, member.cookie, 'CRM_LEAD_ASSIGNED')

    const byModule = await inbox(workspace.id, member.cookie, '?module=CRM')
    expect(byModule.items.map((i) => i.kind)).toContain('CRM_LEAD_ASSIGNED')

    const otherKind = await inbox(
      workspace.id,
      member.cookie,
      '?kind=CRM_SALE_WON',
    )
    expect(otherKind.items).toEqual([])

    const otherModule = await inbox(
      workspace.id,
      member.cookie,
      '?module=SERVICE_DESK',
    )
    expect(otherModule.items).toEqual([])
  })

  it('should notify the owner when an opportunity is created', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')
    await seedPipeline(workspace.id, user.cookie)

    const created = await postJson(
      api(workspace.id, 'crm/opportunities'),
      { name: 'Plano Fibra 500', amount: 1200, ownerId: member.id },
      user.cookie,
    )
    expect(created.status).toBe(201)

    const data = await waitForKind(
      workspace.id,
      member.cookie,
      'CRM_OPPORTUNITY_CREATED',
    )
    expect(data.items[0].title).toBe('Nova oportunidade: Plano Fibra 500')
  })

  it('should skip the in-app notice of a kind the user muted', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')
    await seedPipeline(workspace.id, user.cookie)
    await putJson(
      api(workspace.id, 'crm/notification-preferences'),
      { preferences: [{ kind: 'LEAD_ASSIGNED', inApp: false }] },
      member.cookie,
    )

    const lead = await createLead(workspace.id, user.cookie, 'Muted Lead')
    await assignLead(workspace.id, user.cookie, lead.id, member.id)
    // A later event of another kind proves the first one had its chance.
    await postJson(
      api(workspace.id, 'crm/opportunities'),
      { name: 'Marker', ownerId: member.id },
      user.cookie,
    )
    await waitForKind(workspace.id, member.cookie, 'CRM_OPPORTUNITY_CREATED')

    const assigned = await inbox(
      workspace.id,
      member.cookie,
      '?kind=CRM_LEAD_ASSIGNED',
    )
    expect(assigned.items).toEqual([])
  })

  it('should deliver a mandatory kind even to a user who muted it before', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')
    await putJson(
      api(workspace.id, 'crm/notification-preferences'),
      { preferences: [{ kind: 'LEAD_ASSIGNED', inApp: false }] },
      member.cookie,
    )
    await patchJson(
      api(workspace.id, 'crm/notification-settings'),
      { mandatoryNotificationKinds: ['LEAD_ASSIGNED'] },
      user.cookie,
    )

    const lead = await createLead(workspace.id, user.cookie, 'Mandatory Lead')
    await assignLead(workspace.id, user.cookie, lead.id, member.id)

    const data = await waitForKind(
      workspace.id,
      member.cookie,
      'CRM_LEAD_ASSIGNED',
    )
    expect(data.items[0].title).toContain('Mandatory Lead')
  })

  it('should send nothing of a kind the manager disabled, or when the CRM notices are off', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')
    await seedPipeline(workspace.id, user.cookie)
    await patchJson(
      api(workspace.id, 'crm/notification-settings'),
      { disabledNotificationKinds: ['LEAD_ASSIGNED'] },
      user.cookie,
    )

    const lead = await createLead(workspace.id, user.cookie, 'Disabled Lead')
    await assignLead(workspace.id, user.cookie, lead.id, member.id)
    await postJson(
      api(workspace.id, 'crm/opportunities'),
      { name: 'Marker', ownerId: member.id },
      user.cookie,
    )
    await waitForKind(workspace.id, member.cookie, 'CRM_OPPORTUNITY_CREATED')
    expect(
      (await inbox(workspace.id, member.cookie, '?kind=CRM_LEAD_ASSIGNED'))
        .items,
    ).toEqual([])

    await patchJson(
      api(workspace.id, 'crm/notification-settings'),
      { crmNotificationsEnabled: false },
      user.cookie,
    )
    await postJson(
      api(workspace.id, 'crm/opportunities'),
      { name: 'Silenced', ownerId: member.id },
      user.cookie,
    )
    // Give the fire-and-forget call time to (not) happen, then count.
    await new Promise((resolve) => setTimeout(resolve, 2_000))
    const after = await inbox(
      workspace.id,
      member.cookie,
      '?kind=CRM_OPPORTUNITY_CREATED',
    )
    expect(after.items).toHaveLength(1)
  })

  it('should group the notices over the daily cap into a digest', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')
    await patchJson(
      api(workspace.id, 'crm/notification-settings'),
      { crmNotificationDailyCapPerUser: 1 },
      user.cookie,
    )

    const first = await createLead(workspace.id, user.cookie, 'First Lead')
    await assignLead(workspace.id, user.cookie, first.id, member.id)
    await waitForKind(workspace.id, member.cookie, 'CRM_LEAD_ASSIGNED')

    const second = await createLead(workspace.id, user.cookie, 'Second Lead')
    await assignLead(workspace.id, user.cookie, second.id, member.id)

    const digest = await waitForKind(
      workspace.id,
      member.cookie,
      'CRM_NOTIFICATION_DIGEST',
    )
    expect(digest.items[0].title).toBe('1 aviso do CRM agrupado hoje')
    const assigned = await inbox(
      workspace.id,
      member.cookie,
      '?kind=CRM_LEAD_ASSIGNED',
    )
    expect(assigned.items).toHaveLength(1)
  })
})
