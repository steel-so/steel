import { describe, expect, it } from 'vitest'
import {
  addMember,
  authenticatedOwner,
  getJson,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { prisma } from '@/src/lib/prisma'

type Strategy = 'PORTFOLIO' | 'PRODUCT' | 'ROUND_ROBIN'

async function seedFunnel(workspaceId: string, cookie: string) {
  const pipeline = await (
    await postJson(
      `/api/workspaces/${workspaceId}/crm/pipelines`,
      { name: 'Vendas' },
      cookie,
    )
  ).json()
  const stage = await (
    await postJson(
      `/api/workspaces/${workspaceId}/crm/pipelines/${pipeline.data.id}/stages`,
      { name: 'Novo' },
      cookie,
    )
  ).json()
  return { pipelineId: pipeline.data.id, stageId: stage.data.id }
}

async function configure(
  workspaceId: string,
  cookie: string,
  opportunityOwnerStrategy: Strategy[],
  opportunityOwnerPool: string[] = [],
) {
  const res = await patchJson(
    `/api/workspaces/${workspaceId}/crm/settings`,
    { opportunityOwnerStrategy, opportunityOwnerPool },
    cookie,
  )
  expect(res.status).toBe(200)
}

async function createOpportunity(
  workspaceId: string,
  cookie: string,
  funnel: { pipelineId: string; stageId: string },
  body: Record<string, unknown> = {},
) {
  const res = await postJson(
    `/api/workspaces/${workspaceId}/crm/opportunities`,
    { name: 'Negócio', ...funnel, ...body },
    cookie,
  )
  expect(res.status).toBe(201)
  return (await res.json()).data as {
    id: string
    ownerId: string | null
    ownerStrategy: Strategy | null
  }
}

describe('opportunity owner routing settings', () => {
  it('should round-trip the ordered strategy and the pool', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')

    const initial = await (
      await getJson(`/api/workspaces/${workspace.id}/crm/settings`, user.cookie)
    ).json()
    expect(initial.data.opportunityOwnerStrategy).toEqual([])
    expect(initial.data.opportunityOwnerPool).toEqual([])

    const saved = await patchJson(
      `/api/workspaces/${workspace.id}/crm/settings`,
      {
        opportunityOwnerStrategy: ['PORTFOLIO', 'PRODUCT', 'ROUND_ROBIN'],
        opportunityOwnerPool: [user.id, member.id],
      },
      user.cookie,
    )
    expect(saved.status).toBe(200)

    const read = await (
      await getJson(`/api/workspaces/${workspace.id}/crm/settings`, user.cookie)
    ).json()
    expect(read.data.opportunityOwnerStrategy).toEqual([
      'PORTFOLIO',
      'PRODUCT',
      'ROUND_ROBIN',
    ])
    expect(read.data.opportunityOwnerPool).toEqual([user.id, member.id])
  })

  it('should reject duplicated rules and block members from changing them', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')

    const duplicated = await patchJson(
      `/api/workspaces/${workspace.id}/crm/settings`,
      { opportunityOwnerStrategy: ['PRODUCT', 'PRODUCT'] },
      user.cookie,
    )
    expect(duplicated.status).toBe(422)

    const forbidden = await patchJson(
      `/api/workspaces/${workspace.id}/crm/settings`,
      { opportunityOwnerStrategy: ['PRODUCT'] },
      member.cookie,
    )
    expect(forbidden.status).toBe(403)
  })
})

describe('POST /api/workspaces/[id]/crm/opportunities owner routing', () => {
  it('should leave the owner empty when no rule is configured', async () => {
    const { user, workspace } = await authenticatedOwner()
    const funnel = await seedFunnel(workspace.id, user.cookie)

    const created = await createOpportunity(workspace.id, user.cookie, funnel)

    expect(created.ownerId).toBeNull()
    expect(created.ownerStrategy).toBeNull()
  })

  it('should inherit the account owner of the company (portfolio)', async () => {
    const { user, workspace } = await authenticatedOwner()
    const seller = await addMember(workspace.id, 'MEMBER')
    const funnel = await seedFunnel(workspace.id, user.cookie)
    await configure(workspace.id, user.cookie, ['PORTFOLIO'])
    const company = await (
      await postJson(
        `/api/workspaces/${workspace.id}/crm/companies`,
        { name: 'Acme', accountOwnerId: seller.id },
        user.cookie,
      )
    ).json()

    const created = await createOpportunity(workspace.id, user.cookie, funnel, {
      companyId: company.data.id,
    })

    expect(created.ownerId).toBe(seller.id)
    expect(created.ownerStrategy).toBe('PORTFOLIO')
  })

  it('should send the opportunity to the owner of its product', async () => {
    const { user, workspace } = await authenticatedOwner()
    const seller = await addMember(workspace.id, 'MEMBER')
    const funnel = await seedFunnel(workspace.id, user.cookie)
    await configure(workspace.id, user.cookie, ['PRODUCT'])
    const product = await prisma.crmProduct.create({
      data: {
        workspaceId: workspace.id,
        createdById: user.id,
        name: 'Plano Pro',
        ownerId: seller.id,
      },
    })

    const created = await createOpportunity(workspace.id, user.cookie, funnel, {
      lineItems: [{ productId: product.id, quantity: 1 }],
    })

    expect(created.ownerId).toBe(seller.id)
    expect(created.ownerStrategy).toBe('PRODUCT')
  })

  it('should follow the configured order and fall through to the next rule', async () => {
    const { user, workspace } = await authenticatedOwner()
    const seller = await addMember(workspace.id, 'MEMBER')
    const funnel = await seedFunnel(workspace.id, user.cookie)
    await configure(
      workspace.id,
      user.cookie,
      ['PORTFOLIO', 'PRODUCT', 'ROUND_ROBIN'],
      [seller.id],
    )

    const created = await createOpportunity(workspace.id, user.cookie, funnel)

    expect(created.ownerId).toBe(seller.id)
    expect(created.ownerStrategy).toBe('ROUND_ROBIN')
  })

  it('should alternate the pool and skip members who left the workspace', async () => {
    const { user, workspace } = await authenticatedOwner()
    const ana = await addMember(workspace.id, 'MEMBER')
    const beto = await addMember(workspace.id, 'MEMBER')
    const gone = await addMember(workspace.id, 'MEMBER')
    const funnel = await seedFunnel(workspace.id, user.cookie)
    await configure(
      workspace.id,
      user.cookie,
      ['ROUND_ROBIN'],
      [ana.id, beto.id, gone.id],
    )
    await prisma.membership.delete({
      where: {
        userId_workspaceId: { userId: gone.id, workspaceId: workspace.id },
      },
    })

    const owners: (string | null)[] = []
    for (let i = 0; i < 4; i++) {
      owners.push(
        (await createOpportunity(workspace.id, user.cookie, funnel)).ownerId,
      )
    }

    expect(owners).not.toContain(gone.id)
    expect(new Set(owners.slice(0, 2))).toEqual(new Set([ana.id, beto.id]))
    expect(owners[2]).toBe(owners[0])
    expect(owners[3]).toBe(owners[1])
  })

  it('should split concurrent creations evenly between the pool', async () => {
    const { user, workspace } = await authenticatedOwner()
    const ana = await addMember(workspace.id, 'MEMBER')
    const beto = await addMember(workspace.id, 'MEMBER')
    const funnel = await seedFunnel(workspace.id, user.cookie)
    await configure(
      workspace.id,
      user.cookie,
      ['ROUND_ROBIN'],
      [ana.id, beto.id],
    )

    const created = await Promise.all(
      Array.from({ length: 6 }, () =>
        createOpportunity(workspace.id, user.cookie, funnel),
      ),
    )

    const counts = new Map<string | null, number>()
    for (const { ownerId } of created) {
      counts.set(ownerId, (counts.get(ownerId) ?? 0) + 1)
    }
    expect(counts.get(ana.id)).toBe(3)
    expect(counts.get(beto.id)).toBe(3)
  })

  it('should keep an explicit owner and clear the hint on a manual reassignment', async () => {
    const { user, workspace } = await authenticatedOwner()
    const seller = await addMember(workspace.id, 'MEMBER')
    const funnel = await seedFunnel(workspace.id, user.cookie)
    await configure(workspace.id, user.cookie, ['ROUND_ROBIN'], [seller.id])

    const explicit = await createOpportunity(
      workspace.id,
      user.cookie,
      funnel,
      {
        ownerId: user.id,
      },
    )
    expect(explicit.ownerId).toBe(user.id)
    expect(explicit.ownerStrategy).toBeNull()

    const routed = await createOpportunity(workspace.id, user.cookie, funnel)
    expect(routed.ownerStrategy).toBe('ROUND_ROBIN')

    const reassigned = await (
      await patchJson(
        `/api/workspaces/${workspace.id}/crm/opportunities/${routed.id}`,
        { ownerId: user.id },
        user.cookie,
      )
    ).json()
    expect(reassigned.data.ownerId).toBe(user.id)
    expect(reassigned.data.ownerStrategy).toBeNull()
  })
})
