import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  createAuthenticatedUser,
  defaultHeaders,
  getJson,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

const crm = (workspaceId: string) => `/api/workspaces/${workspaceId}/crm`
const DAY_MS = 24 * 60 * 60 * 1000
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS)

async function seedOpportunity(workspaceId: string, cookie: string) {
  const pipeline = await (
    await postJson(`${crm(workspaceId)}/pipelines`, { name: 'Vendas' }, cookie)
  ).json()
  const stage = await (
    await postJson(
      `${crm(workspaceId)}/pipelines/${pipeline.data.id}/stages`,
      { name: 'Demonstração' },
      cookie,
    )
  ).json()
  const created = await postJson(
    `${crm(workspaceId)}/opportunities`,
    {
      name: 'Contrato Acme',
      pipelineId: pipeline.data.id,
      stageId: stage.data.id,
    },
    cookie,
  )
  expect(created.status).toBe(201)
  return (await created.json()).data as { id: string }
}

describe('GET /api/workspaces/[id]/crm/demo-meetings', () => {
  it('returns 401 via middleware when unauthenticated', async () => {
    const res = await fetch(
      `${BASE_URL}/api/workspaces/some-id/crm/demo-meetings`,
      { headers: defaultHeaders },
    )
    expect(res.status).toBe(401)
  })

  it('returns 403 for a user outside the workspace', async () => {
    const { workspace } = await authenticatedOwner()
    const stranger = await createAuthenticatedUser()
    const res = await getJson(
      `${crm(workspace.id)}/demo-meetings`,
      stranger.cookie,
    )
    expect(res.status).toBe(403)
  })
})

describe('demo meetings of an opportunity', () => {
  it('schedules, lists, reschedules, completes and cancels', async () => {
    const { user, workspace } = await authenticatedOwner()
    const opportunity = await seedOpportunity(workspace.id, user.cookie)
    const url = `${crm(workspace.id)}/opportunities/${opportunity.id}/demo-meetings`

    const created = await postJson(
      url,
      {
        startsAt: inDays(2).toISOString(),
        format: 'ONLINE',
        location: 'https://meet.example.com/demo',
        attendees: ['ana@acme.com'],
      },
      user.cookie,
    )
    expect(created.status).toBe(201)
    const { meeting, leadSync } = (await created.json()).data
    expect(leadSync).toBe('NOT_APPLICABLE')
    expect(meeting.kind).toBe('DEMO')
    expect(meeting.status).toBe('SCHEDULED')
    expect(meeting.opportunityId).toBe(opportunity.id)
    expect(meeting.attendees).toEqual(['ana@acme.com'])

    const listed = await getJson(url, user.cookie)
    expect(listed.status).toBe(200)
    expect(((await listed.json()).data as unknown[]).length).toBe(1)

    const nextStart = inDays(3)
    const moved = await patchJson(
      `${crm(workspace.id)}/demo-meetings/${meeting.id}`,
      { action: 'reschedule', startsAt: nextStart.toISOString() },
      user.cookie,
    )
    expect(moved.status).toBe(200)
    expect(new Date((await moved.json()).data.startsAt).getTime()).toBe(
      nextStart.getTime(),
    )

    const done = await patchJson(
      `${crm(workspace.id)}/demo-meetings/${meeting.id}`,
      { action: 'complete' },
      user.cookie,
    )
    expect(done.status).toBe(200)
    expect((await done.json()).data.status).toBe('DONE')

    const again = await patchJson(
      `${crm(workspace.id)}/demo-meetings/${meeting.id}`,
      { action: 'cancel' },
      user.cookie,
    )
    expect(again.status).toBe(409)
  })

  it('cancels a scheduled demo', async () => {
    const { user, workspace } = await authenticatedOwner()
    const opportunity = await seedOpportunity(workspace.id, user.cookie)
    const created = await postJson(
      `${crm(workspace.id)}/opportunities/${opportunity.id}/demo-meetings`,
      { startsAt: inDays(1).toISOString() },
      user.cookie,
    )
    const meeting = (await created.json()).data.meeting as { id: string }

    const res = await patchJson(
      `${crm(workspace.id)}/demo-meetings/${meeting.id}`,
      { action: 'cancel' },
      user.cookie,
    )

    expect(res.status).toBe(200)
    expect((await res.json()).data.status).toBe('CANCELED')
  })

  it('appears in the generic calendar events with its kind', async () => {
    const { user, workspace } = await authenticatedOwner()
    const opportunity = await seedOpportunity(workspace.id, user.cookie)
    await postJson(
      `${crm(workspace.id)}/opportunities/${opportunity.id}/demo-meetings`,
      { startsAt: inDays(1).toISOString() },
      user.cookie,
    )

    const res = await getJson(
      `${crm(workspace.id)}/calendar-events?opportunityId=${opportunity.id}`,
      user.cookie,
    )

    expect(res.status).toBe(200)
    const events = (await res.json()).data as { kind: string }[]
    expect(events.map((event) => event.kind)).toEqual(['DEMO'])
  })

  it('rejects a start in the past and an unknown action', async () => {
    const { user, workspace } = await authenticatedOwner()
    const opportunity = await seedOpportunity(workspace.id, user.cookie)

    const past = await postJson(
      `${crm(workspace.id)}/opportunities/${opportunity.id}/demo-meetings`,
      { startsAt: inDays(-1).toISOString() },
      user.cookie,
    )
    expect(past.status).toBe(422)

    const bad = await patchJson(
      `${crm(workspace.id)}/demo-meetings/whatever`,
      { action: 'explode' },
      user.cookie,
    )
    expect(bad.status).toBe(422)
  })
})
