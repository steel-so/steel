import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  getJson,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'

const crm = (workspaceId: string) => `/api/workspaces/${workspaceId}/crm`

async function seedLead(workspaceId: string, cookie: string) {
  const res = await postJson(
    `${crm(workspaceId)}/leads`,
    { name: 'Jane Doe', emails: ['jane@acme.com'], source: 'Indicação' },
    cookie,
  )
  expect(res.status).toBe(201)
  return (await res.json()).data as { id: string }
}

const DAY_MS = 24 * 60 * 60 * 1000

describe('follow-ups on /crm/tasks', () => {
  it('creates a follow-up linked to a lead, assigned to the creator', async () => {
    const { user, workspace } = await authenticatedOwner()
    const lead = await seedLead(workspace.id, user.cookie)
    const dueDate = new Date(Date.now() + DAY_MS).toISOString()

    const res = await postJson(
      `${crm(workspace.id)}/tasks`,
      {
        title: 'Retomar proposta',
        kind: 'FOLLOW_UP',
        leadId: lead.id,
        dueDate,
      },
      user.cookie,
    )

    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.data.kind).toBe('FOLLOW_UP')
    expect(body.data.leadId).toBe(lead.id)
    expect(body.data.assigneeId).toBe(user.id)

    const listed = await getJson(
      `${crm(workspace.id)}/tasks?leadId=${lead.id}`,
      user.cookie,
    )
    expect(listed.status).toBe(200)
    const rows = (await listed.json()).data as { id: string }[]
    expect(rows.map((row) => row.id)).toContain(body.data.id)
  })

  it('rejects a follow-up without a due date or without a link', async () => {
    const { user, workspace } = await authenticatedOwner()
    const lead = await seedLead(workspace.id, user.cookie)

    const noDate = await postJson(
      `${crm(workspace.id)}/tasks`,
      { title: 'x', kind: 'FOLLOW_UP', leadId: lead.id },
      user.cookie,
    )
    expect(noDate.status).toBe(422)

    const noLink = await postJson(
      `${crm(workspace.id)}/tasks`,
      { title: 'x', kind: 'FOLLOW_UP', dueDate: new Date().toISOString() },
      user.cookie,
    )
    expect(noLink.status).toBe(422)
  })

  it('lists only overdue open follow-ups with ?kind=FOLLOW_UP&overdue=true', async () => {
    const { user, workspace } = await authenticatedOwner()
    const lead = await seedLead(workspace.id, user.cookie)
    const base = { kind: 'FOLLOW_UP', leadId: lead.id }

    const late = await (
      await postJson(
        `${crm(workspace.id)}/tasks`,
        {
          ...base,
          title: 'Atrasado',
          dueDate: new Date(Date.now() - DAY_MS).toISOString(),
        },
        user.cookie,
      )
    ).json()
    await postJson(
      `${crm(workspace.id)}/tasks`,
      {
        ...base,
        title: 'No prazo',
        dueDate: new Date(Date.now() + DAY_MS).toISOString(),
      },
      user.cookie,
    )
    const doneLate = await (
      await postJson(
        `${crm(workspace.id)}/tasks`,
        {
          ...base,
          title: 'Atrasado e concluído',
          dueDate: new Date(Date.now() - DAY_MS).toISOString(),
        },
        user.cookie,
      )
    ).json()
    await patchJson(
      `${crm(workspace.id)}/tasks/${doneLate.data.id}`,
      { status: 'DONE' },
      user.cookie,
    )

    const res = await getJson(
      `${crm(workspace.id)}/tasks?kind=FOLLOW_UP&overdue=true`,
      user.cookie,
    )

    expect(res.status).toBe(200)
    const rows = (await res.json()).data as { id: string }[]
    expect(rows.map((row) => row.id)).toEqual([late.data.id])
  })
})
