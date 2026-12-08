import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { alertKey, CrmGoalRepository as Repo } from '../crm-goal.repository'

async function seedBase() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  return { workspace, user }
}

async function createGoal(
  workspaceId: string,
  userId: string,
  overrides?: Partial<Parameters<typeof Repo.create>[0]>,
) {
  return expectOk(
    await Repo.create({
      workspaceId,
      metric: 'LEADS_CAPTURED',
      scope: 'USER',
      ownerUserId: userId,
      periodicity: 'MONTHLY',
      target: 10,
      createdById: userId,
      ...overrides,
    }),
  )
}

const start = new Date('2026-05-01T00:00:00.000Z')
const end = new Date('2026-05-31T23:59:59.000Z')

describe('CrmGoalRepository', () => {
  describe('create() / findById() / update()', () => {
    it('should create a goal with owner and find it', async () => {
      const { workspace, user } = await seedBase()
      const goal = await createGoal(workspace.id, user.id, { name: 'Meta' })
      expect(goal.owner?.id).toBe(user.id)
      expect(goal.team).toBeNull()

      const found = expectOk(await Repo.findById(goal.id, workspace.id))
      expect(found.name).toBe('Meta')
    })

    it('should return CRM_GOAL_NOT_FOUND for other workspace or soft-deleted goal', async () => {
      const { workspace, user } = await seedBase()
      const other = await seedWorkspace()
      const goal = await createGoal(workspace.id, user.id)
      expectErr(await Repo.findById(goal.id, other.id), 'CRM_GOAL_NOT_FOUND')
      expectOk(await Repo.softDelete(goal.id))
      expectErr(
        await Repo.findById(goal.id, workspace.id),
        'CRM_GOAL_NOT_FOUND',
      )
    })

    it('should update a goal and fail on a missing one', async () => {
      const { workspace, user } = await seedBase()
      const goal = await createGoal(workspace.id, user.id)
      const updated = expectOk(
        await Repo.update(goal.id, {
          target: 50,
          active: false,
          updatedById: user.id,
        }),
      )
      expect(updated).toMatchObject({ active: false })
      expect(Number(updated.target)).toBe(50)
      expect((await Repo.update('missing', { target: 1 })).ok).toBe(false)
    })

    it('should return a db error when the owner does not exist', async () => {
      const { workspace, user } = await seedBase()
      const result = await Repo.create({
        workspaceId: workspace.id,
        metric: 'LEADS_CAPTURED',
        scope: 'USER',
        ownerUserId: 'missing',
        periodicity: 'MONTHLY',
        target: 1,
        createdById: user.id,
      })
      expect(result.ok).toBe(false)
    })
  })

  describe('listByWorkspace()', () => {
    it('should hide inactive goals unless asked, and soft-deleted ones always', async () => {
      const { workspace, user } = await seedBase()
      const active = await createGoal(workspace.id, user.id)
      const inactive = await createGoal(workspace.id, user.id)
      expectOk(await Repo.update(inactive.id, { active: false }))
      const deleted = await createGoal(workspace.id, user.id)
      expectOk(await Repo.softDelete(deleted.id))
      const other = await seedWorkspace()
      await createGoal(other.id, user.id)

      expect(
        expectOk(await Repo.listByWorkspace(workspace.id)).map((g) => g.id),
      ).toEqual([active.id])
      expect(
        expectOk(
          await Repo.listByWorkspace(workspace.id, { includeInactive: true }),
        )
          .map((g) => g.id)
          .sort(),
      ).toEqual([active.id, inactive.id].sort())
    })
  })

  describe('quota mirror', () => {
    it('should create, update and remove the goal of a quota', async () => {
      const { workspace, user } = await seedBase()
      const input = {
        workspaceId: workspace.id,
        ownerUserId: user.id,
        periodicity: 'MONTHLY' as const,
        target: 100,
        customStartsAt: start,
        customEndsAt: end,
        legacyQuotaId: 'quota-1',
        actorId: user.id,
      }
      expect(expectOk(await Repo.findByLegacyQuotaId('quota-1'))).toBeNull()
      expectOk(await Repo.upsertFromQuota(input))
      const created = expectOk(await Repo.findByLegacyQuotaId('quota-1'))
      expect(created).toMatchObject({ metric: 'SALES_VALUE' })
      expect(Number(created?.target)).toBe(100)

      await prisma.crmGoal.update({
        where: { id: created?.id ?? '' },
        data: { deletedAt: new Date(), active: false },
      })
      expectOk(await Repo.upsertFromQuota({ ...input, target: 200 }))
      const revived = expectOk(await Repo.findByLegacyQuotaId('quota-1'))
      expect(revived).toMatchObject({
        deletedAt: null,
        active: true,
        updatedById: user.id,
      })
      expect(Number(revived?.target)).toBe(200)

      expectOk(await Repo.deleteByQuota('quota-1'))
      expect(expectOk(await Repo.findByLegacyQuotaId('quota-1'))).toBeNull()
    })
  })

  describe('listTeams()', () => {
    it('should list teams with member ids ordered by name', async () => {
      const { workspace, user } = await seedBase()
      const member = await seedUser()
      const b = await prisma.whatsAppTeam.create({
        data: { workspaceId: workspace.id, name: 'B' },
      })
      const a = await prisma.whatsAppTeam.create({
        data: { workspaceId: workspace.id, name: 'A' },
      })
      await prisma.whatsAppTeamMember.createMany({
        data: [
          { teamId: a.id, userId: user.id },
          { teamId: a.id, userId: member.id },
        ],
      })
      const other = await seedWorkspace()
      await prisma.whatsAppTeam.create({
        data: { workspaceId: other.id, name: 'Z' },
      })

      const teams = expectOk(await Repo.listTeams(workspace.id))
      expect(teams.map((t) => t.name)).toEqual(['A', 'B'])
      expect(teams[0]?.memberIds.sort()).toEqual([user.id, member.id].sort())
      expect(teams[1]).toEqual({ id: b.id, name: 'B', memberIds: [] })
    })

    it('should support team-scoped goals with members', async () => {
      const { workspace, user } = await seedBase()
      const team = await prisma.whatsAppTeam.create({
        data: { workspaceId: workspace.id, name: 'Time' },
      })
      await prisma.whatsAppTeamMember.create({
        data: { teamId: team.id, userId: user.id },
      })
      const goal = await createGoal(workspace.id, user.id, {
        scope: 'TEAM',
        ownerUserId: null,
        teamId: team.id,
      })
      expect(goal.team?.members.map((m) => m.userId)).toEqual([user.id])
    })
  })

  describe('worker batches', () => {
    it('should list active goals for evaluation and all non-deleted for closing', async () => {
      const { workspace, user } = await seedBase()
      const active = await createGoal(workspace.id, user.id)
      const inactive = await createGoal(workspace.id, user.id)
      expectOk(await Repo.update(inactive.id, { active: false }))
      const deleted = await createGoal(workspace.id, user.id)
      expectOk(await Repo.softDelete(deleted.id))

      expect(
        expectOk(await Repo.listActiveForEvaluation()).map((g) => g.id),
      ).toEqual([active.id])
      expect(
        expectOk(await Repo.listAllForClosing())
          .map((g) => g.id)
          .sort(),
      ).toEqual([active.id, inactive.id].sort())
    })
  })

  describe('results', () => {
    const row = (
      workspaceId: string,
      goalId: string,
      periodStart: Date,
      achieved = 5,
    ) => ({
      workspaceId,
      goalId,
      metric: 'LEADS_CAPTURED' as const,
      periodStart,
      periodEnd: end,
      target: 10,
      achieved,
      pct: 50,
    })

    it('should create results idempotently and list them with filters', async () => {
      const { workspace, user } = await seedBase()
      const other = await seedUser()
      const goal = await createGoal(workspace.id, user.id)
      const otherGoal = await createGoal(workspace.id, other.id)
      const earlier = new Date('2026-04-01T00:00:00.000Z')

      expect(expectOk(await Repo.createResults([]))).toBe(0)
      expect(
        expectOk(
          await Repo.createResults([
            row(workspace.id, goal.id, start),
            row(workspace.id, goal.id, earlier),
            row(workspace.id, otherGoal.id, start),
          ]),
        ),
      ).toBe(3)
      expect(
        expectOk(
          await Repo.createResults([row(workspace.id, goal.id, start, 99)]),
        ),
      ).toBe(0)

      const all = expectOk(
        await Repo.listResults({ workspaceId: workspace.id, limit: 10 }),
      )
      expect(all).toHaveLength(3)
      expect(all[0]?.goal.ownerUserId).toBeDefined()

      const byGoal = expectOk(
        await Repo.listResults({
          workspaceId: workspace.id,
          goalId: goal.id,
          limit: 10,
        }),
      )
      expect(byGoal.map((r) => r.periodStart)).toEqual([start, earlier])
      expect(Number(byGoal[0]?.achieved)).toBe(5)

      const byUser = expectOk(
        await Repo.listResults({
          workspaceId: workspace.id,
          userIds: [other.id],
          limit: 10,
        }),
      )
      expect(byUser.map((r) => r.goalId)).toEqual([otherGoal.id])

      expect(
        expectOk(
          await Repo.listResults({ workspaceId: workspace.id, limit: 1 }),
        ),
      ).toHaveLength(1)
    })

    it('should return the latest snapshot start per goal', async () => {
      const { workspace, user } = await seedBase()
      const goal = await createGoal(workspace.id, user.id)
      const empty = await createGoal(workspace.id, user.id)
      const earlier = new Date('2026-04-01T00:00:00.000Z')
      expectOk(
        await Repo.createResults([
          row(workspace.id, goal.id, earlier),
          row(workspace.id, goal.id, start),
        ]),
      )

      const map = expectOk(await Repo.latestResultStarts([goal.id, empty.id]))
      expect(map.get(goal.id)).toEqual(start)
      expect(map.has(empty.id)).toBe(false)
    })
  })

  describe('alerts', () => {
    it('should claim a threshold once and list the sent ones', async () => {
      const { workspace, user } = await seedBase()
      const goal = await createGoal(workspace.id, user.id)
      const data = {
        workspaceId: workspace.id,
        goalId: goal.id,
        periodStart: start,
        threshold: 80,
      }

      expect(expectOk(await Repo.listSentThresholds([]))).toEqual(new Map())
      expect(expectOk(await Repo.claimAlert(data))).toBe(true)
      expect(expectOk(await Repo.claimAlert(data))).toBe(false)

      expectOk(await Repo.recordAlerts([]))
      expectOk(
        await Repo.recordAlerts([
          { ...data, threshold: 50 },
          { ...data, threshold: 80 },
        ]),
      )

      const sent = expectOk(
        await Repo.listSentThresholds([
          { goalId: goal.id, periodStart: start },
        ]),
      )
      expect([...(sent.get(alertKey(goal.id, start)) ?? [])].sort()).toEqual([
        50, 80,
      ])
      expect(
        expectOk(
          await Repo.listSentThresholds([
            { goalId: goal.id, periodStart: end },
          ]),
        ).size,
      ).toBe(0)
    })
  })
})
