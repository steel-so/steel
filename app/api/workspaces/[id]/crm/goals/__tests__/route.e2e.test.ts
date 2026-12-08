import { describe, expect, it } from 'vitest'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedCrmOpportunity } from '@/src/__tests__/factories/crm-opportunity.factory'
import {
  seedCrmPipeline,
  seedCrmPipelineStage,
} from '@/src/__tests__/factories/crm-pipeline.factory'
import {
  addMember,
  authenticatedOwner,
  deleteJson,
  getJson,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { prisma } from '@/src/lib/prisma'

const goalsUrl = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/goals`

async function createGoal(
  workspaceId: string,
  cookie: string,
  body: Record<string, unknown>,
) {
  const res = await postJson(goalsUrl(workspaceId), body, cookie)
  return { status: res.status, body: await res.json() }
}

describe('CRM goals CRUD', () => {
  it('should create, read, update and delete a personal goal', async () => {
    const { user, workspace } = await authenticatedOwner()

    const created = await createGoal(workspace.id, user.cookie, {
      metric: 'PROPOSALS_SENT',
      periodicity: 'WEEKLY',
      target: 10,
    })
    expect(created.status).toBe(201)
    expect(created.body.data).toMatchObject({
      metric: 'PROPOSALS_SENT',
      scope: 'USER',
      ownerUserId: user.id,
      periodicity: 'WEEKLY',
      target: 10,
      achieved: 0,
      pct: 0,
      remaining: 10,
      canManage: true,
    })
    const id = created.body.data.id as string

    const listed = await getJson(
      `${goalsUrl(workspace.id)}?view=mine`,
      user.cookie,
    )
    expect(listed.status).toBe(200)
    expect((await listed.json()).data.map((g: { id: string }) => g.id)).toEqual(
      [id],
    )

    const updated = await patchJson(
      `${goalsUrl(workspace.id)}/${id}`,
      { target: 20, name: 'Semana forte' },
      user.cookie,
    )
    expect(updated.status).toBe(200)
    expect((await updated.json()).data).toMatchObject({
      target: 20,
      name: 'Semana forte',
    })

    const deleted = await deleteJson(
      `${goalsUrl(workspace.id)}/${id}`,
      user.cookie,
    )
    expect(deleted.status).toBe(200)
    const gone = await getJson(`${goalsUrl(workspace.id)}/${id}`, user.cookie)
    expect(gone.status).toBe(404)
  })

  it('should reject invalid goals with 422', async () => {
    const { user, workspace } = await authenticatedOwner()

    const zero = await createGoal(workspace.id, user.cookie, {
      metric: 'MRR',
      periodicity: 'MONTHLY',
      target: 0,
    })
    expect(zero.status).toBe(422)

    const teamWithoutTeam = await createGoal(workspace.id, user.cookie, {
      metric: 'SALES_WON',
      scope: 'TEAM',
      periodicity: 'MONTHLY',
      target: 5,
    })
    expect(teamWithoutTeam.status).toBe(422)

    const badRange = await createGoal(workspace.id, user.cookie, {
      metric: 'SALES_WON',
      periodicity: 'MONTHLY',
      target: 5,
      customStartsAt: '2026-12-10T03:00:00.000Z',
      customEndsAt: '2026-12-01T03:00:00.000Z',
    })
    expect(badRange.status).toBe(422)
  })

  it('should accept a custom date range and measure inside it', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await createGoal(workspace.id, user.cookie, {
      metric: 'LEADS_CAPTURED',
      periodicity: 'MONTHLY',
      target: 3,
      customStartsAt: '2026-01-01T03:00:00.000Z',
      customEndsAt: '2026-01-15T03:00:00.000Z',
    })
    expect(created.status).toBe(201)
    expect(created.body.data.periodStart).toBe('2026-01-01T03:00:00.000Z')
    expect(created.body.data.periodEnd).toBe('2026-01-15T03:00:00.000Z')
  })

  it('should require authentication', async () => {
    const { workspace } = await authenticatedOwner()
    const res = await getJson(goalsUrl(workspace.id))
    expect(res.status).toBe(401)
  })
})

describe('CRM goals permissions', () => {
  it('should let a member manage only goals of their own', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')

    const own = await createGoal(workspace.id, member.cookie, {
      metric: 'MEETINGS_DONE',
      periodicity: 'WEEKLY',
      target: 4,
    })
    expect(own.status).toBe(201)
    expect(own.body.data.ownerUserId).toBe(member.id)

    const forOther = await createGoal(workspace.id, member.cookie, {
      metric: 'MEETINGS_DONE',
      periodicity: 'WEEKLY',
      target: 4,
      ownerUserId: user.id,
    })
    expect(forOther.status).toBe(403)

    const managerGoal = await createGoal(workspace.id, user.cookie, {
      metric: 'MEETINGS_DONE',
      periodicity: 'WEEKLY',
      target: 6,
      ownerUserId: member.id,
    })
    expect(managerGoal.status).toBe(201)
    expect(managerGoal.body.data.ownerUserId).toBe(member.id)
  })

  it('should hide goals of other people from a member and show them to a manager', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')
    const ownerGoal = await createGoal(workspace.id, user.cookie, {
      metric: 'LEADS_CAPTURED',
      periodicity: 'MONTHLY',
      target: 30,
    })
    const goalId = ownerGoal.body.data.id as string

    const memberList = await getJson(goalsUrl(workspace.id), member.cookie)
    expect((await memberList.json()).data).toEqual([])
    const memberGet = await getJson(
      `${goalsUrl(workspace.id)}/${goalId}`,
      member.cookie,
    )
    expect(memberGet.status).toBe(404)
    const memberPatch = await patchJson(
      `${goalsUrl(workspace.id)}/${goalId}`,
      { target: 1 },
      member.cookie,
    )
    expect(memberPatch.status).toBe(404)

    const managerList = await getJson(goalsUrl(workspace.id), user.cookie)
    expect((await managerList.json()).data).toHaveLength(1)
  })

  it('should deny non-members', async () => {
    const { workspace } = await authenticatedOwner()
    const { user: outsider } = await authenticatedOwner()
    const res = await getJson(goalsUrl(workspace.id), outsider.cookie)
    expect(res.status).toBe(403)
  })
})

describe('CRM team goals', () => {
  it('should create a team goal, show it to team members only and block their edits', async () => {
    const { user, workspace } = await authenticatedOwner()
    const inTeam = await addMember(workspace.id, 'MEMBER')
    const outside = await addMember(workspace.id, 'MEMBER')
    const team = await prisma.whatsAppTeam.create({
      data: { workspaceId: workspace.id, name: 'Vendas SP' },
    })
    await prisma.whatsAppTeamMember.createMany({
      data: [
        { teamId: team.id, userId: user.id },
        { teamId: team.id, userId: inTeam.id },
      ],
    })

    const memberCreate = await createGoal(workspace.id, inTeam.cookie, {
      metric: 'SALES_WON',
      scope: 'TEAM',
      teamId: team.id,
      periodicity: 'MONTHLY',
      target: 10,
    })
    expect(memberCreate.status).toBe(403)

    const created = await createGoal(workspace.id, user.cookie, {
      metric: 'SALES_WON',
      scope: 'TEAM',
      teamId: team.id,
      periodicity: 'MONTHLY',
      target: 10,
    })
    expect(created.status).toBe(201)
    expect(created.body.data).toMatchObject({
      scope: 'TEAM',
      teamId: team.id,
      teamName: 'Vendas SP',
      ownerUserId: null,
    })
    expect(created.body.data.contributors).toHaveLength(2)
    const goalId = created.body.data.id as string

    const teamsForMember = await getJson(
      `${goalsUrl(workspace.id)}/teams`,
      inTeam.cookie,
    )
    expect((await teamsForMember.json()).data).toEqual([
      {
        id: team.id,
        name: 'Vendas SP',
        memberIds: expect.arrayContaining([user.id, inTeam.id]),
      },
    ])

    const seen = await getJson(
      `${goalsUrl(workspace.id)}?view=team`,
      inTeam.cookie,
    )
    expect((await seen.json()).data.map((g: { id: string }) => g.id)).toEqual([
      goalId,
    ])
    const hidden = await getJson(
      `${goalsUrl(workspace.id)}?view=team`,
      outside.cookie,
    )
    expect((await hidden.json()).data).toEqual([])

    const edit = await patchJson(
      `${goalsUrl(workspace.id)}/${goalId}`,
      { target: 20 },
      inTeam.cookie,
    )
    expect(edit.status).toBe(403)
    const del = await deleteJson(
      `${goalsUrl(workspace.id)}/${goalId}`,
      inTeam.cookie,
    )
    expect(del.status).toBe(403)
  })

  it('should reject a team of another workspace', async () => {
    const { user, workspace } = await authenticatedOwner()
    const { workspace: other } = await authenticatedOwner()
    const foreign = await prisma.whatsAppTeam.create({
      data: { workspaceId: other.id, name: 'Outra' },
    })
    const res = await createGoal(workspace.id, user.cookie, {
      metric: 'SALES_WON',
      scope: 'TEAM',
      teamId: foreign.id,
      periodicity: 'MONTHLY',
      target: 10,
    })
    expect(res.status).toBe(422)
  })
})

describe('CRM goals progress from real data', () => {
  it('should compute every metric from seeded leads, meetings and won deals', async () => {
    const { user, workspace } = await authenticatedOwner()
    const now = new Date()

    const leads = []
    for (let i = 0; i < 3; i++) {
      leads.push(
        await seedCrmLead(workspace.id, user.id, {
          name: `Lead ${i}`,
          ownerId: user.id,
        }),
      )
    }
    await prisma.crmLeadMeeting.create({
      data: {
        leadId: leads[0].id,
        workspaceId: workspace.id,
        scheduledAt: new Date(now.getTime() - 60_000),
        format: 'ONLINE',
        interestDetails: 'Plano fibra',
        identifiedNeed: 'Link dedicado',
        createdById: user.id,
      },
    })
    await prisma.crmLeadContactAttempt.create({
      data: {
        leadId: leads[1].id,
        workspaceId: workspace.id,
        contactedWith: 'Maria',
        channel: 'PHONE',
        outcome: 'REACHED',
        occurredAt: now,
        createdById: user.id,
      },
    })

    const pipeline = await seedCrmPipeline(workspace.id, user.id)
    const won = await seedCrmPipelineStage(pipeline.id, {
      name: 'Ganho',
      category: 'WON',
    })
    const first = await seedCrmOpportunity(
      workspace.id,
      user.id,
      pipeline.id,
      won.id,
      {
        name: 'Deal A',
        amount: 1000 as never,
      },
    )
    const second = await seedCrmOpportunity(
      workspace.id,
      user.id,
      pipeline.id,
      won.id,
      {
        name: 'Deal B',
        amount: 500 as never,
      },
    )
    await prisma.crmOpportunity.updateMany({
      where: { id: { in: [first.id, second.id] } },
      data: { ownerId: user.id, wonAt: now },
    })
    await prisma.crmOpportunityLineItem.createMany({
      data: [
        {
          opportunityId: first.id,
          name: 'Plano',
          total: 300,
          billingType: 'MONTHLY',
        },
        {
          opportunityId: second.id,
          name: 'Anual',
          total: 1200,
          billingType: 'YEARLY',
        },
        {
          opportunityId: second.id,
          name: 'Instalação',
          total: 900,
          billingType: 'ONE_TIME',
        },
      ],
    })

    const specs: [string, number, number][] = [
      ['LEADS_CAPTURED', 6, 3],
      ['LEADS_WORKED', 6, 2],
      ['LEADS_QUALIFIED', 2, 1],
      ['MEETINGS_DONE', 2, 1],
      ['SALES_WON', 4, 2],
      ['SALES_VALUE', 3000, 1500],
      ['MRR', 800, 400],
    ]
    for (const [metric, target] of specs) {
      const res = await createGoal(workspace.id, user.cookie, {
        metric,
        periodicity: 'YEARLY',
        target,
      })
      expect(res.status).toBe(201)
    }

    const listed = await getJson(
      `${goalsUrl(workspace.id)}?view=mine`,
      user.cookie,
    )
    const data = (await listed.json()).data as {
      metric: string
      achieved: number
      pct: number
      remaining: number
      target: number
    }[]
    for (const [metric, target, achieved] of specs) {
      const goal = data.find((g) => g.metric === metric)
      expect(goal, metric).toBeDefined()
      expect(goal?.achieved, metric).toBe(achieved)
      expect(goal?.pct, metric).toBe(Math.round((achieved / target) * 100))
      expect(goal?.remaining, metric).toBe(target - achieved)
    }
  })

  it('should not count work of other members or of another workspace', async () => {
    const { user, workspace } = await authenticatedOwner()
    const other = await addMember(workspace.id, 'MEMBER')
    const { user: stranger, workspace: foreign } = await authenticatedOwner()
    await seedCrmLead(workspace.id, user.id, { ownerId: other.id })
    await seedCrmLead(foreign.id, stranger.id, { ownerId: user.id })

    const created = await createGoal(workspace.id, user.cookie, {
      metric: 'LEADS_CAPTURED',
      periodicity: 'YEARLY',
      target: 5,
    })
    expect(created.body.data.achieved).toBe(0)
  })

  it('should rank members on a metric with their personal target', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')
    for (let i = 0; i < 3; i++) {
      await seedCrmLead(workspace.id, user.id, { ownerId: member.id })
    }
    await seedCrmLead(workspace.id, user.id, { ownerId: user.id })
    await createGoal(workspace.id, user.cookie, {
      metric: 'LEADS_CAPTURED',
      periodicity: 'YEARLY',
      target: 4,
      ownerUserId: member.id,
    })

    const res = await getJson(
      `${goalsUrl(workspace.id)}/ranking?metric=LEADS_CAPTURED&periodicity=YEARLY`,
      member.cookie,
    )
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.rows).toEqual([
      {
        userId: member.id,
        name: expect.any(String),
        achieved: 3,
        target: 4,
        pct: 75,
      },
      {
        userId: user.id,
        name: expect.any(String),
        achieved: 1,
        target: null,
        pct: null,
      },
    ])

    const invalid = await getJson(
      `${goalsUrl(workspace.id)}/ranking?metric=NOPE`,
      member.cookie,
    )
    expect(invalid.status).toBe(422)
  })
})

describe('CRM goals history', () => {
  it('should list closed periods with streaks, scoped to what the viewer sees', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')
    const mine = await createGoal(workspace.id, member.cookie, {
      metric: 'PROPOSALS_SENT',
      periodicity: 'WEEKLY',
      target: 10,
    })
    const theirs = await createGoal(workspace.id, user.cookie, {
      metric: 'PROPOSALS_SENT',
      periodicity: 'WEEKLY',
      target: 10,
    })
    const week = (n: number) => new Date(Date.UTC(2026, 10, 2 + 7 * n, 3))
    const pcts = [100, 50, 100, 120]
    for (const [goalId, owner] of [
      [mine.body.data.id, member.id],
      [theirs.body.data.id, user.id],
    ] as const) {
      expect(owner).toBeTruthy()
      await prisma.crmGoalPeriodResult.createMany({
        data: pcts.map((pct, n) => ({
          workspaceId: workspace.id,
          goalId,
          metric: 'PROPOSALS_SENT' as const,
          periodStart: week(n),
          periodEnd: week(n + 1),
          target: 10,
          achieved: pct / 10,
          pct,
        })),
      })
    }

    const res = await getJson(
      `${goalsUrl(workspace.id)}/history`,
      member.cookie,
    )
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.results).toHaveLength(4)
    expect(data.results[0]).toMatchObject({ pct: 120, reached: true })
    expect(data.streak).toEqual({ current: 2, best: 2, reached: 3, total: 4 })
    expect(data.perUser).toEqual([
      expect.objectContaining({ userId: member.id, current: 2, best: 2 }),
    ])

    const manager = await getJson(
      `${goalsUrl(workspace.id)}/history`,
      user.cookie,
    )
    expect((await manager.json()).data.results).toHaveLength(8)
    const filtered = await getJson(
      `${goalsUrl(workspace.id)}/history?goalId=${mine.body.data.id}`,
      user.cookie,
    )
    expect((await filtered.json()).data.results).toHaveLength(4)
  })

  it('should be empty before any period closes', async () => {
    const { user, workspace } = await authenticatedOwner()
    const res = await getJson(`${goalsUrl(workspace.id)}/history`, user.cookie)
    expect((await res.json()).data).toEqual({
      results: [],
      streak: { current: 0, best: 0, reached: 0, total: 0 },
      perUser: [],
    })
  })
})

describe('CRM goals and the legacy quotas', () => {
  it('should mirror a quota as a goal and keep both targets in sync', async () => {
    const { user, workspace } = await authenticatedOwner()

    const quota = await postJson(
      `/api/workspaces/${workspace.id}/crm/quotas`,
      {
        ownerId: user.id,
        period: 'MONTH',
        periodKey: '2026-08',
        targetAmount: 50000,
      },
      user.cookie,
    )
    expect(quota.status).toBe(201)
    const quotaId = (await quota.json()).data.id as string

    const listed = await getJson(goalsUrl(workspace.id), user.cookie)
    const goal = (await listed.json()).data.find(
      (g: { legacyQuotaId: string | null }) => g.legacyQuotaId === quotaId,
    )
    expect(goal).toMatchObject({
      metric: 'SALES_VALUE',
      scope: 'USER',
      ownerUserId: user.id,
      periodicity: 'MONTHLY',
      target: 50000,
      periodStart: '2026-08-01T03:00:00.000Z',
      periodEnd: '2026-09-01T03:00:00.000Z',
    })

    const fromGoal = await patchJson(
      `${goalsUrl(workspace.id)}/${goal.id}`,
      { target: 70000 },
      user.cookie,
    )
    expect(fromGoal.status).toBe(200)
    const quotas = await getJson(
      `/api/workspaces/${workspace.id}/crm/quotas`,
      user.cookie,
    )
    expect((await quotas.json()).data[0].targetAmount).toBe(70000)

    const fromQuota = await patchJson(
      `/api/workspaces/${workspace.id}/crm/quotas/${quotaId}`,
      { targetAmount: 80000 },
      user.cookie,
    )
    expect(fromQuota.status).toBe(200)
    const again = await getJson(
      `${goalsUrl(workspace.id)}/${goal.id}`,
      user.cookie,
    )
    expect((await again.json()).data.target).toBe(80000)

    const removed = await deleteJson(
      `/api/workspaces/${workspace.id}/crm/quotas/${quotaId}`,
      user.cookie,
    )
    expect(removed.status).toBe(200)
    const after = await getJson(
      `${goalsUrl(workspace.id)}/${goal.id}`,
      user.cookie,
    )
    expect(after.status).toBe(404)
  })
})
