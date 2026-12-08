import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  createAuthenticatedUser,
  defaultHeaders,
  deleteJson,
  getJson,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import { prisma } from '@/src/lib/prisma'

type Item = {
  id: string
  category: string
  action: string
  summary: string
  occurredAt: string
  actor: { id: string | null; label: string; origin: string }
  origin: string
  channel: string
  diff: { label: string; before: string; after: string }[]
}
type Page = { items: Item[]; nextCursor: string | null }

async function createLead(
  workspaceId: string,
  cookie: string,
  body: Record<string, unknown> = {},
) {
  const res = await postJson(
    `/api/workspaces/${workspaceId}/crm/leads`,
    {
      name: 'Jane Doe',
      emails: ['jane@acme.com'],
      source: 'ads',
      jobTitle: 'Gerente',
      ...body,
    },
    cookie,
  )
  expect(res.status).toBe(201)
  return (await res.json()).data as { id: string }
}

async function timeline(
  workspaceId: string,
  segment: string,
  id: string,
  cookie: string,
  query = '',
): Promise<Page> {
  const res = await getJson(
    `/api/workspaces/${workspaceId}/crm/${segment}/${id}/timeline${query}`,
    cookie,
  )
  expect(res.status).toBe(200)
  return (await res.json()).data as Page
}

describe('GET /api/workspaces/[id]/crm/leads/[leadId]/timeline', () => {
  it('should return 401 via middleware when unauthenticated', async () => {
    const res = await fetch(
      `${BASE_URL}/api/workspaces/some-id/crm/leads/some-lead/timeline`,
      { headers: defaultHeaders },
    )
    expect(res.status).toBe(401)
  })

  it('should return 403 when the user is not a workspace member', async () => {
    const { user, workspace } = await authenticatedOwner()
    const lead = await createLead(workspace.id, user.cookie)
    const stranger = await createAuthenticatedUser()

    const res = await getJson(
      `/api/workspaces/${workspace.id}/crm/leads/${lead.id}/timeline`,
      stranger.cookie,
    )
    expect(res.status).toBe(403)
  })

  it('should return 404 for a lead that does not exist in the workspace', async () => {
    const { user, workspace } = await authenticatedOwner()
    const res = await getJson(
      `/api/workspaces/${workspace.id}/crm/leads/nope/timeline`,
      user.cookie,
    )
    expect(res.status).toBe(404)
  })

  it('should show how the lead was captured', async () => {
    const { user, workspace } = await authenticatedOwner()
    const lead = await createLead(workspace.id, user.cookie)

    const page = await timeline(workspace.id, 'leads', lead.id, user.cookie)
    const capture = page.items.find((i) => i.category === 'CAPTURE')
    expect(capture).toBeDefined()
    expect(capture?.summary).toContain('Lead captado via')
  })

  it('should record a field update with before/after and the actor', async () => {
    const { user, workspace } = await authenticatedOwner()
    const lead = await createLead(workspace.id, user.cookie)

    const updated = await patchJson(
      `/api/workspaces/${workspace.id}/crm/leads/${lead.id}`,
      { jobTitle: 'Diretor' },
      user.cookie,
    )
    expect(updated.status).toBe(200)

    const page = await timeline(workspace.id, 'leads', lead.id, user.cookie)
    const change = page.items.find((i) => i.category === 'PROFILE_CHANGE')
    expect(change).toBeDefined()
    expect(change?.diff).toContainEqual({
      label: 'Cargo',
      before: 'Gerente',
      after: 'Diretor',
    })
    expect(change?.actor.id).toBe(user.id)
    expect(change?.actor.label).toBe(user.name)
    expect(change?.origin).toBe('USER')
    expect(change?.channel).toBe('Manual (interface)')
    expect(Number.isNaN(Date.parse(change?.occurredAt ?? ''))).toBe(false)
  })

  it('should not record a write that changes nothing', async () => {
    const { user, workspace } = await authenticatedOwner()
    const lead = await createLead(workspace.id, user.cookie)
    await patchJson(
      `/api/workspaces/${workspace.id}/crm/leads/${lead.id}`,
      { jobTitle: 'Gerente' },
      user.cookie,
    )
    const page = await timeline(
      workspace.id,
      'leads',
      lead.id,
      user.cookie,
      '?categories=PROFILE_CHANGE',
    )
    expect(page.items).toHaveLength(0)
  })

  it('should filter by category, period and actor', async () => {
    const { user, workspace } = await authenticatedOwner()
    const lead = await createLead(workspace.id, user.cookie)
    await patchJson(
      `/api/workspaces/${workspace.id}/crm/leads/${lead.id}`,
      { jobTitle: 'Diretor' },
      user.cookie,
    )

    const onlyChanges = await timeline(
      workspace.id,
      'leads',
      lead.id,
      user.cookie,
      '?categories=PROFILE_CHANGE',
    )
    expect(onlyChanges.items.length).toBeGreaterThan(0)
    expect(
      onlyChanges.items.every((i) => i.category === 'PROFILE_CHANGE'),
    ).toBe(true)

    const future = await timeline(
      workspace.id,
      'leads',
      lead.id,
      user.cookie,
      '?from=2999-01-01',
    )
    expect(future.items).toHaveLength(0)

    const byUser = await timeline(
      workspace.id,
      'leads',
      lead.id,
      user.cookie,
      `?categories=PROFILE_CHANGE&actor=${user.id}`,
    )
    expect(byUser.items.length).toBeGreaterThan(0)

    const byAutomation = await timeline(
      workspace.id,
      'leads',
      lead.id,
      user.cookie,
      '?categories=PROFILE_CHANGE&actor=automation',
    )
    expect(byAutomation.items).toHaveLength(0)
  })

  it('should reject an unknown category', async () => {
    const { user, workspace } = await authenticatedOwner()
    const lead = await createLead(workspace.id, user.cookie)
    const res = await getJson(
      `/api/workspaces/${workspace.id}/crm/leads/${lead.id}/timeline?categories=NOPE`,
      user.cookie,
    )
    expect(res.status).toBe(400)
  })

  it('should paginate with a cursor without repeating entries', async () => {
    const { user, workspace } = await authenticatedOwner()
    const lead = await createLead(workspace.id, user.cookie)
    for (const title of ['A', 'B', 'C']) {
      await patchJson(
        `/api/workspaces/${workspace.id}/crm/leads/${lead.id}`,
        { jobTitle: title },
        user.cookie,
      )
    }

    const first = await timeline(
      workspace.id,
      'leads',
      lead.id,
      user.cookie,
      '?limit=2',
    )
    expect(first.items).toHaveLength(2)
    expect(first.nextCursor).toBeTruthy()
    const second = await timeline(
      workspace.id,
      'leads',
      lead.id,
      user.cookie,
      `?limit=2&cursor=${encodeURIComponent(first.nextCursor as string)}`,
    )
    const firstIds = new Set(first.items.map((i) => i.id))
    expect(second.items.length).toBeGreaterThan(0)
    expect(second.items.some((i) => firstIds.has(i.id))).toBe(false)
  })

  it('should export the history as CSV', async () => {
    const { user, workspace } = await authenticatedOwner()
    const lead = await createLead(workspace.id, user.cookie)
    await patchJson(
      `/api/workspaces/${workspace.id}/crm/leads/${lead.id}`,
      { jobTitle: 'Diretor' },
      user.cookie,
    )

    const res = await getJson(
      `/api/workspaces/${workspace.id}/crm/leads/${lead.id}/timeline?format=csv`,
      user.cookie,
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/csv')
    expect(res.headers.get('content-disposition')).toContain('attachment')
    const text = await res.text()
    expect(text).toContain('Alteração cadastral')
    expect(text).toContain('Cargo: Gerente')
    expect(text).toContain('Cargo: Diretor')
  })

  it('should keep the history after the lead is deleted', async () => {
    const { user, workspace } = await authenticatedOwner()
    const lead = await createLead(workspace.id, user.cookie)
    const removed = await deleteJson(
      `/api/workspaces/${workspace.id}/crm/leads/${lead.id}`,
      user.cookie,
    )
    expect(removed.status).toBe(200)

    const page = await timeline(workspace.id, 'leads', lead.id, user.cookie)
    expect(page.items.some((i) => i.category === 'CAPTURE')).toBe(true)
    expect(
      page.items.some((i) =>
        i.diff.some((d) => d.label === 'Removido em'),
      ),
    ).toBe(true)
  })
})

describe('person timeline: lists and opt-out', () => {
  async function createPerson(workspaceId: string, cookie: string) {
    const res = await postJson(
      `/api/workspaces/${workspaceId}/crm/people`,
      { name: 'Maria Souza', emails: ['maria@acme.com'] },
      cookie,
    )
    expect(res.status).toBe(201)
    return (await res.json()).data as { id: string }
  }

  it('should list the inclusion in and the removal from a mailing list', async () => {
    const { user, workspace } = await authenticatedOwner()
    const person = await createPerson(workspace.id, user.cookie)
    const list = (
      await (
        await postJson(
          `/api/workspaces/${workspace.id}/crm/mailing-lists`,
          { name: 'Clientes VIP' },
          user.cookie,
        )
      ).json()
    ).data as { id: string }
    const member = (
      await (
        await postJson(
          `/api/workspaces/${workspace.id}/crm/mailing-lists/${list.id}/members`,
          { email: 'maria@acme.com', personId: person.id },
          user.cookie,
        )
      ).json()
    ).data as { id: string }

    const afterAdd = await timeline(
      workspace.id,
      'people',
      person.id,
      user.cookie,
      '?categories=LIST_MEMBERSHIP',
    )
    expect(afterAdd.items.map((i) => i.action)).toEqual(['list.added'])
    expect(afterAdd.items[0].actor.id).toBe(user.id)

    const removed = await deleteJson(
      `/api/workspaces/${workspace.id}/crm/mailing-lists/${list.id}/members/${member.id}`,
      user.cookie,
    )
    expect(removed.status).toBe(200)

    const afterRemove = await timeline(
      workspace.id,
      'people',
      person.id,
      user.cookie,
      '?categories=LIST_MEMBERSHIP',
    )
    expect(afterRemove.items.map((i) => i.action).sort()).toEqual([
      'list.added',
      'list.removed',
    ])
    const removal = afterRemove.items.find((i) => i.action === 'list.removed')
    expect(removal?.actor.id).toBe(user.id)
    expect(removal?.diff).toContainEqual({
      label: 'list',
      before: 'Clientes VIP',
      after: '—',
    })
  })

  it('should show an e-mail opt-out in COMMS_BLOCK_OPTOUT', async () => {
    const { user, workspace } = await authenticatedOwner()
    const person = await createPerson(workspace.id, user.cookie)
    await prisma.crmEmailOptOut.create({
      data: {
        workspaceId: workspace.id,
        email: 'maria@acme.com',
        personId: person.id,
        source: 'LINK',
      },
    })

    const page = await timeline(
      workspace.id,
      'people',
      person.id,
      user.cookie,
      '?categories=COMMS_BLOCK_OPTOUT',
    )
    expect(page.items).toHaveLength(1)
    expect(page.items[0]).toMatchObject({
      action: 'email.opted_out',
      origin: 'WEBHOOK',
    })
  })

  it('should show the person edits and answer the customer route', async () => {
    const { user, workspace } = await authenticatedOwner()
    const person = await createPerson(workspace.id, user.cookie)
    await patchJson(
      `/api/workspaces/${workspace.id}/crm/people/${person.id}`,
      { city: 'Recife' },
      user.cookie,
    )
    const page = await timeline(
      workspace.id,
      'people',
      person.id,
      user.cookie,
      '?categories=PROFILE_CHANGE',
    )
    expect(page.items[0].diff).toContainEqual({
      label: 'Cidade',
      before: '—',
      after: 'Recife',
    })

    const customer = await timeline(
      workspace.id,
      'customers',
      person.id,
      user.cookie,
      '?kind=PERSON&categories=PROFILE_CHANGE',
    )
    expect(customer.items).toHaveLength(page.items.length)
  })
})

describe('company and opportunity timelines', () => {
  it('should return 200 with an empty-or-captured history', async () => {
    const { user, workspace } = await authenticatedOwner()
    const company = (
      await (
        await postJson(
          `/api/workspaces/${workspace.id}/crm/companies`,
          { name: 'Acme' },
          user.cookie,
        )
      ).json()
    ).data as { id: string }
    await patchJson(
      `/api/workspaces/${workspace.id}/crm/companies/${company.id}`,
      { name: 'Acme Ltda' },
      user.cookie,
    )
    const page = await timeline(
      workspace.id,
      'companies',
      company.id,
      user.cookie,
      '?categories=PROFILE_CHANGE',
    )
    expect(page.items[0].diff).toContainEqual({
      label: 'Nome',
      before: 'Acme',
      after: 'Acme Ltda',
    })
  })

  it('should return 404 for an opportunity of another workspace', async () => {
    const a = await authenticatedOwner()
    const b = await authenticatedOwner()
    const res = await getJson(
      `/api/workspaces/${b.workspace.id}/crm/opportunities/${a.workspace.id}/timeline`,
      b.user.cookie,
    )
    expect(res.status).toBe(404)
  })
})
