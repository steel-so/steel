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

async function seedFunnel(workspaceId: string, cookie: string) {
  const pipeline = await (
    await postJson(`${crm(workspaceId)}/pipelines`, { name: 'Vendas' }, cookie)
  ).json()
  const stage = await (
    await postJson(
      `${crm(workspaceId)}/pipelines/${pipeline.data.id}/stages`,
      { name: 'Proposta' },
      cookie,
    )
  ).json()
  return { pipelineId: pipeline.data.id, stageId: stage.data.id }
}

describe('GET /api/workspaces/[id]/crm/forecast', () => {
  it('returns 401 via middleware when unauthenticated', async () => {
    const res = await fetch(`${BASE_URL}/api/workspaces/some-id/crm/forecast`, {
      headers: defaultHeaders,
    })
    expect(res.status).toBe(401)
  })

  it('returns 403 for a user outside the workspace', async () => {
    const { workspace } = await authenticatedOwner()
    const stranger = await createAuthenticatedUser()
    const res = await getJson(`${crm(workspace.id)}/forecast`, stranger.cookie)
    expect(res.status).toBe(403)
  })

  it('buckets open deals without a close date and releases them once dated', async () => {
    const { user, workspace } = await authenticatedOwner()
    const { pipelineId, stageId } = await seedFunnel(workspace.id, user.cookie)

    const created = await postJson(
      `${crm(workspace.id)}/opportunities`,
      {
        name: 'Sem data',
        pipelineId,
        stageId,
        amount: 1000,
        probability: 50,
      },
      user.cookie,
    )
    expect(created.status).toBe(201)
    const opportunity = (await created.json()).data as { id: string }

    const before = await getJson(`${crm(workspace.id)}/forecast`, user.cookie)
    expect(before.status).toBe(200)
    const undated = (await before.json()).data.noCloseDate
    expect(undated.count).toBe(1)
    expect(undated.amount).toBe(1000)
    expect(undated.weightedAmount).toBe(500)
    expect(undated.items[0].id).toBe(opportunity.id)

    const dated = await patchJson(
      `${crm(workspace.id)}/opportunities/${opportunity.id}`,
      { closeDate: new Date().toISOString() },
      user.cookie,
    )
    expect(dated.status).toBe(200)

    const after = await getJson(`${crm(workspace.id)}/forecast`, user.cookie)
    const data = (await after.json()).data
    expect(data.noCloseDate.count).toBe(0)
    expect(data.rows.length).toBeGreaterThan(0)
  })

  it('exposes the weighted value and a warning on the opportunity forecast', async () => {
    const { user, workspace } = await authenticatedOwner()
    const { pipelineId, stageId } = await seedFunnel(workspace.id, user.cookie)
    const created = await postJson(
      `${crm(workspace.id)}/opportunities`,
      {
        name: 'Quase fechando',
        pipelineId,
        stageId,
        amount: 2000,
        probability: 80,
      },
      user.cookie,
    )
    const opportunity = (await created.json()).data as { id: string }

    const res = await getJson(
      `${crm(workspace.id)}/opportunities/${opportunity.id}/close-forecast`,
      user.cookie,
    )

    expect(res.status).toBe(200)
    const data = (await res.json()).data
    expect(data.weightedAmount).toBe(1600)
    expect(data.closeDate).toBeNull()
    expect(data.missingCloseDateWarning).toBe(true)
  })

  it('lets an owner turn the missing-date warning off', async () => {
    const { user, workspace } = await authenticatedOwner()
    const res = await patchJson(
      `${crm(workspace.id)}/close-date-policy`,
      { warningEnabled: false },
      user.cookie,
    )
    expect(res.status).toBe(200)
    expect((await res.json()).data.warningEnabled).toBe(false)
  })
})
