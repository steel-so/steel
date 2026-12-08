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

const SYSTEM_TRIGGERS = [
  'message-delivered',
  'message-read',
  'email-opened',
  'link-clicked',
  'button-clicked',
  'message-replied',
  'no-response',
  'lead-score-changed',
  'commercial-interest-detected',
  'proposal-sent',
  'proposal-accepted',
  'proposal-declined',
  'goal-reached',
  'contract-expiring',
]

function definition(data: Record<string, unknown>) {
  return {
    trigger: { id: 'trigger', position: { x: 0, y: 0 }, data },
    nodes: [
      {
        id: 'n1',
        position: { x: 200, y: 0 },
        data: {
          type: 'create-record',
          entity: 'task',
          fields: { title: 'Acompanhar' },
        },
      },
    ],
    edges: [{ id: 'e1', source: 'trigger', target: 'n1' }],
  }
}

async function workflowWithTrigger(
  workspaceId: string,
  cookie: string,
  data: Record<string, unknown>,
) {
  const created = await (
    await postJson(
      `/api/workspaces/${workspaceId}/crm/workflows`,
      { name: 'Automação' },
      cookie,
    )
  ).json()
  const base = `/api/workspaces/${workspaceId}/crm/workflows/${created.data.id}`
  const draft = await patchJson(
    `${base}/draft`,
    { definition: definition(data) },
    cookie,
  )
  return { id: created.data.id as string, base, draft }
}

describe('GET /api/workspaces/[id]/crm/workflow-triggers', () => {
  it('should return 401 via middleware when unauthenticated', async () => {
    const res = await fetch(
      `${BASE_URL}/api/workspaces/some-id/crm/workflow-triggers`,
      { headers: defaultHeaders },
    )
    expect(res.status).toBe(401)
  })

  it('should return 403 when user is not a workspace member', async () => {
    const { workspace } = await authenticatedOwner()
    const stranger = await createAuthenticatedUser()

    const res = await getJson(
      `/api/workspaces/${workspace.id}/crm/workflow-triggers`,
      stranger.cookie,
    )
    expect(res.status).toBe(403)
  })

  it('should list the lead-created trigger and the system triggers with their fields', async () => {
    const { user, workspace } = await authenticatedOwner()

    const res = await getJson(
      `/api/workspaces/${workspace.id}/crm/workflow-triggers`,
      user.cookie,
    )

    expect(res.status).toBe(200)
    const body = await res.json()
    const ids = body.data.map((entry: { id: string }) => entry.id)
    expect(ids).toContain('lead-created')
    for (const id of SYSTEM_TRIGGERS) expect(ids).toContain(id)
    const noResponse = body.data.find(
      (entry: { id: string }) => entry.id === 'no-response',
    )
    expect(noResponse.emission).toBe('scan')
    expect(noResponse.configFields.length).toBeGreaterThan(0)
  })
})

describe('system triggers in the workflow editor API', () => {
  it('should accept a system trigger in the draft and activate it', async () => {
    const { user, workspace } = await authenticatedOwner()
    const flow = await workflowWithTrigger(workspace.id, user.cookie, {
      type: 'no-response',
      waitAmount: 2,
      waitUnit: 'hours',
    })
    expect(flow.draft.status).toBe(200)

    const activated = await postJson(`${flow.base}/activate`, {}, user.cookie)
    expect(activated.status).toBe(200)
    const body = await activated.json()
    expect(body.data.status).toBe('ACTIVE')
  })

  it('should reject a trigger config that fails its schema', async () => {
    const { user, workspace } = await authenticatedOwner()
    const flow = await workflowWithTrigger(workspace.id, user.cookie, {
      type: 'contract-expiring',
      daysBefore: -3,
    })
    expect(flow.draft.status).toBe(422)
  })
})

describe('a workflow fires when the real endpoint is called', () => {
  it('should run a lead-created workflow when a lead is created', async () => {
    const { user, workspace } = await authenticatedOwner()
    const flow = await workflowWithTrigger(workspace.id, user.cookie, {
      type: 'record-is-created',
      entity: 'lead',
    })
    await postJson(`${flow.base}/activate`, {}, user.cookie)

    const lead = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads`,
      { name: 'Jane Doe', emails: ['jane@acme.com'], source: 'Google Ads' },
      user.cookie,
    )
    expect(lead.status).toBe(201)

    const runs = await waitForRuns(flow.base, user.cookie)
    expect(runs.length).toBeGreaterThanOrEqual(1)
    expect(runs[0].triggerType).toBe('record-is-created')
  })
})

async function waitForRuns(base: string, cookie: string) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const res = await getJson(`${base}/runs`, cookie)
    const body = await res.json()
    if (body.data?.length) return body.data as { triggerType: string }[]
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  return []
}
