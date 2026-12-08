import type { Role } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

const mocks = vi.hoisted(() => ({ measureGoals: vi.fn(), query: vi.fn() }))

vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/src/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/src/lib/crm-goals/evaluate', () => ({
  measureGoals: mocks.measureGoals,
}))
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-goal.repository')
vi.mock('@/src/repositories/crm-quota.repository')

import { auditMutation } from '@/lib/axiom/audit'
import { CrmGoalRepository } from '@/src/repositories/crm-goal.repository'
import { CrmQuotaRepository } from '@/src/repositories/crm-quota.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { CrmGoalService } from '../crm-goal.service'

const goals = vi.mocked(CrmGoalRepository)
const quotas = vi.mocked(CrmQuotaRepository)
const memberships = vi.mocked(MembershipRepository)
const moduleAccess = vi.mocked(WorkspaceModuleAccessRepository)

const NOW = new Date('2026-12-09T15:00:00Z')
const WEEK = {
  start: new Date('2026-12-07T03:00:00Z'),
  end: new Date('2026-12-14T03:00:00Z'),
}

function asRole(role: Role) {
  memberships.findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role })),
  )
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: 'g1',
    workspaceId: 'ws1',
    name: null,
    metric: 'PROPOSALS_SENT',
    scope: 'USER',
    ownerUserId: 'u1',
    teamId: null,
    periodicity: 'WEEKLY',
    target: 10,
    customStartsAt: null,
    customEndsAt: null,
    active: true,
    legacyQuotaId: null,
    createdById: 'u1',
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    deletedAt: null,
    owner: { id: 'u1', name: 'Ana', email: 'ana@x.com' },
    team: null,
    ...overrides,
    // biome-ignore lint/suspicious/noExplicitAny: fixture of the repository row
  } as any
}

const createDto = {
  metric: 'PROPOSALS_SENT' as const,
  scope: 'USER' as const,
  periodicity: 'WEEKLY' as const,
  target: 10,
}

beforeEach(() => {
  vi.clearAllMocks()
  moduleAccess.isEnabled.mockResolvedValue(ok(true))
  goals.listTeams.mockResolvedValue(
    ok([
      { id: 't1', name: 'Vendas', memberIds: ['u1', 'u2'] },
      { id: 't2', name: 'Suporte', memberIds: ['u3'] },
    ]),
  )
  memberships.listWithUserByWorkspace.mockResolvedValue(
    ok([
      // biome-ignore lint/suspicious/noExplicitAny: partial membership fixture
      { user: { id: 'u1', name: 'Ana', email: 'a@x.com', image: null } } as any,
      // biome-ignore lint/suspicious/noExplicitAny: partial membership fixture
      { user: { id: 'u2', name: 'Bia', email: 'b@x.com', image: null } } as any,
    ]),
  )
  mocks.measureGoals.mockImplementation(async (_db, subjects) => {
    return new Map(
      subjects.map((subject: { id: string }) => [
        subject.id,
        {
          period: WEEK,
          achieved: 4,
          byUser: new Map([
            ['u1', 3],
            ['u2', 1],
          ]),
        },
      ]),
    )
  })
})

describe('CrmGoalService.list()', () => {
  it('shows a member only own goals and the goals of own teams', async () => {
    asRole('MEMBER')
    goals.listByWorkspace.mockResolvedValue(
      ok([
        row({ id: 'own' }),
        row({ id: 'other', ownerUserId: 'u9' }),
        row({
          id: 'team-mine',
          scope: 'TEAM',
          ownerUserId: null,
          teamId: 't1',
          team: {
            id: 't1',
            name: 'Vendas',
            members: [{ userId: 'u1' }, { userId: 'u2' }],
          },
        }),
        row({
          id: 'team-foreign',
          scope: 'TEAM',
          ownerUserId: null,
          teamId: 't2',
          team: { id: 't2', name: 'Suporte', members: [{ userId: 'u3' }] },
        }),
      ]),
    )

    const list = expectOk(
      await CrmGoalService.list(
        'u1',
        'ws1',
        { view: 'all', includeInactive: 'false' },
        NOW,
      ),
    )

    expect(list.map((goal) => goal.id)).toEqual(['own', 'team-mine'])
    expect(list[0]).toMatchObject({ achieved: 4, pct: 40, canManage: true })
    expect(list[1].canManage).toBe(false)
    expect(list[1].contributors).toEqual([
      { userId: 'u1', name: 'Ana', achieved: 3 },
      { userId: 'u2', name: 'Bia', achieved: 1 },
    ])
  })

  it('shows managers everything and filters by view', async () => {
    asRole('ADMIN')
    goals.listByWorkspace.mockResolvedValue(
      ok([
        row({ id: 'a' }),
        row({ id: 'b', ownerUserId: 'u9' }),
        row({
          id: 'c',
          scope: 'TEAM',
          ownerUserId: null,
          teamId: 't2',
          team: { id: 't2', name: 'Suporte', members: [{ userId: 'u3' }] },
        }),
      ]),
    )

    const all = expectOk(
      await CrmGoalService.list(
        'u1',
        'ws1',
        { view: 'all', includeInactive: 'false' },
        NOW,
      ),
    )
    expect(all).toHaveLength(3)
    const mine = expectOk(
      await CrmGoalService.list(
        'u1',
        'ws1',
        { view: 'mine', includeInactive: 'false' },
        NOW,
      ),
    )
    expect(mine.map((goal) => goal.id)).toEqual(['a'])
    const team = expectOk(
      await CrmGoalService.list(
        'u1',
        'ws1',
        { view: 'team', includeInactive: 'false' },
        NOW,
      ),
    )
    expect(team.map((goal) => goal.id)).toEqual(['c'])
  })

  it('refuses non-members', async () => {
    memberships.findByUserAndWorkspace.mockResolvedValue(ok(null))
    expectErr(
      await CrmGoalService.list(
        'x',
        'ws1',
        { view: 'all', includeInactive: 'false' },
        NOW,
      ),
      'FORBIDDEN',
    )
  })
})

describe('CrmGoalService.create()', () => {
  beforeEach(() => {
    goals.create.mockImplementation(async (data) =>
      ok(row({ ...data, id: 'new' })),
    )
  })

  it('lets a member create a goal for themselves', async () => {
    asRole('MEMBER')
    memberships.findByUserAndWorkspace.mockResolvedValue(
      ok(createFakeMembership({ role: 'MEMBER' })),
    )

    const created = expectOk(
      await CrmGoalService.create('u1', 'ws1', createDto),
    )

    expect(created.id).toBe('new')
    expect(goals.create).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerUserId: 'u1',
        scope: 'USER',
        teamId: null,
        createdById: 'u1',
      }),
    )
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'crm_goal', action: 'create' }),
    )
  })

  it('forbids a member from creating for someone else or for a team', async () => {
    asRole('MEMBER')
    expectErr(
      await CrmGoalService.create('u1', 'ws1', {
        ...createDto,
        ownerUserId: 'u2',
      }),
      'FORBIDDEN',
    )
    expectErr(
      await CrmGoalService.create('u1', 'ws1', {
        ...createDto,
        scope: 'TEAM',
        teamId: 't1',
      }),
      'FORBIDDEN',
    )
    expect(goals.create).not.toHaveBeenCalled()
  })

  it('lets a manager create for another member and for a team', async () => {
    asRole('ADMIN')
    expectOk(
      await CrmGoalService.create('u1', 'ws1', {
        ...createDto,
        ownerUserId: 'u2',
      }),
    )
    expectOk(
      await CrmGoalService.create('u1', 'ws1', {
        ...createDto,
        scope: 'TEAM',
        teamId: 't1',
      }),
    )
    expect(goals.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        scope: 'TEAM',
        teamId: 't1',
        ownerUserId: null,
      }),
    )
  })

  it('rejects an owner outside the workspace and an unknown team', async () => {
    asRole('ADMIN')
    memberships.findByUserAndWorkspace
      .mockResolvedValueOnce(ok(createFakeMembership({ role: 'ADMIN' })))
      .mockResolvedValueOnce(ok(null))
    expectErr(
      await CrmGoalService.create('u1', 'ws1', {
        ...createDto,
        ownerUserId: 'ghost',
      }),
      'VALIDATION_ERROR',
    )
    asRole('ADMIN')
    expectErr(
      await CrmGoalService.create('u1', 'ws1', {
        ...createDto,
        scope: 'TEAM',
        teamId: 'nope',
      }),
      'VALIDATION_ERROR',
    )
  })
})

describe('CrmGoalService.update() and remove()', () => {
  it('lets the owner edit a personal goal', async () => {
    asRole('MEMBER')
    goals.findById.mockResolvedValue(ok(row()))
    goals.update.mockResolvedValue(ok(row({ target: 20 })))

    const updated = expectOk(
      await CrmGoalService.update('u1', 'ws1', 'g1', { target: 20 }),
    )

    expect(updated.target).toBe(20)
    expect(goals.update).toHaveBeenCalledWith(
      'g1',
      expect.objectContaining({ target: 20, updatedById: 'u1' }),
    )
  })

  it('forbids a member from editing a team goal they can see', async () => {
    asRole('MEMBER')
    goals.findById.mockResolvedValue(
      ok(
        row({
          scope: 'TEAM',
          ownerUserId: null,
          teamId: 't1',
          team: { id: 't1', name: 'Vendas', members: [{ userId: 'u1' }] },
        }),
      ),
    )
    expectErr(
      await CrmGoalService.update('u1', 'ws1', 'g1', { target: 5 }),
      'FORBIDDEN',
    )
    expectErr(await CrmGoalService.remove('u1', 'ws1', 'g1'), 'FORBIDDEN')
  })

  it('hides goals of other people from a member as not found', async () => {
    asRole('MEMBER')
    goals.findById.mockResolvedValue(ok(row({ ownerUserId: 'u9' })))
    expectErr(
      await CrmGoalService.update('u1', 'ws1', 'g1', { target: 5 }),
      'RESOURCE_NOT_FOUND',
    )
  })

  it('validates the custom range as a pair', async () => {
    asRole('ADMIN')
    goals.findById.mockResolvedValue(ok(row()))
    expectErr(
      await CrmGoalService.update('u1', 'ws1', 'g1', {
        customStartsAt: '2026-12-01T03:00:00.000Z',
      }),
      'VALIDATION_ERROR',
    )
    expectErr(
      await CrmGoalService.update('u1', 'ws1', 'g1', {
        customStartsAt: '2026-12-10T03:00:00.000Z',
        customEndsAt: '2026-12-01T03:00:00.000Z',
      }),
      'VALIDATION_ERROR',
    )
  })

  it('keeps the quota in step when a migrated goal changes or goes away', async () => {
    asRole('ADMIN')
    goals.findById.mockResolvedValue(ok(row({ legacyQuotaId: 'q1' })))
    goals.update.mockResolvedValue(ok(row({ legacyQuotaId: 'q1', target: 99 })))
    goals.softDelete.mockResolvedValue(ok(undefined))
    quotas.update.mockResolvedValue(ok({} as never))
    quotas.delete.mockResolvedValue(ok(undefined))

    expectOk(await CrmGoalService.update('u1', 'ws1', 'g1', { target: 99 }))
    expect(quotas.update).toHaveBeenCalledWith('q1', {
      targetAmount: 99,
      updatedById: 'u1',
    })

    expectOk(await CrmGoalService.remove('u1', 'ws1', 'g1'))
    expect(goals.softDelete).toHaveBeenCalledWith('g1')
    expect(quotas.delete).toHaveBeenCalledWith('q1')
  })
})

describe('CrmGoalService.syncFromQuota()', () => {
  it('mirrors a monthly quota as a SALES_VALUE goal bound to its month', async () => {
    goals.upsertFromQuota.mockResolvedValue(ok(undefined))
    expectOk(
      await CrmGoalService.syncFromQuota('u1', {
        id: 'q1',
        workspaceId: 'ws1',
        ownerId: 'u2',
        period: 'MONTH',
        periodKey: '2026-12',
        // biome-ignore lint/suspicious/noExplicitAny: Decimal fixture
        targetAmount: 50000 as any,
      }),
    )
    expect(goals.upsertFromQuota).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      ownerUserId: 'u2',
      periodicity: 'MONTHLY',
      target: 50000,
      customStartsAt: new Date('2026-12-01T03:00:00.000Z'),
      customEndsAt: new Date('2027-01-01T03:00:00.000Z'),
      legacyQuotaId: 'q1',
      actorId: 'u1',
    })
  })

  it('drops the goal when the quota target is zero', async () => {
    goals.deleteByQuota.mockResolvedValue(ok(undefined))
    expectOk(
      await CrmGoalService.syncFromQuota('u1', {
        id: 'q1',
        workspaceId: 'ws1',
        ownerId: 'u2',
        period: 'QUARTER',
        periodKey: '2026-Q4',
        // biome-ignore lint/suspicious/noExplicitAny: Decimal fixture
        targetAmount: 0 as any,
      }),
    )
    expect(goals.deleteByQuota).toHaveBeenCalledWith('q1')
    expect(goals.upsertFromQuota).not.toHaveBeenCalled()
  })
})

describe('CrmGoalService.history()', () => {
  it('computes streaks per goal and per user, hiding foreign goals', async () => {
    asRole('MEMBER')
    const result = (
      id: string,
      day: number,
      pct: number,
      owner: string | null,
    ) => ({
      id,
      workspaceId: 'ws1',
      goalId: 'g1',
      metric: 'PROPOSALS_SENT',
      periodStart: new Date(
        `2026-11-${String(day).padStart(2, '0')}T03:00:00Z`,
      ),
      periodEnd: new Date(
        `2026-11-${String(day + 1).padStart(2, '0')}T03:00:00Z`,
      ),
      target: 10,
      achieved: pct / 10,
      pct,
      closedAt: new Date('2026-12-01T00:00:00Z'),
      goal: { ownerUserId: owner, teamId: null },
    })
    goals.listResults.mockResolvedValue(
      ok([
        // biome-ignore lint/suspicious/noExplicitAny: result fixture
        result('r4', 4, 100, 'u1') as any,
        // biome-ignore lint/suspicious/noExplicitAny: result fixture
        result('r3', 3, 120, 'u1') as any,
        // biome-ignore lint/suspicious/noExplicitAny: result fixture
        result('r2', 2, 40, 'u1') as any,
        // biome-ignore lint/suspicious/noExplicitAny: result fixture
        result('r1', 1, 100, 'u1') as any,
        // biome-ignore lint/suspicious/noExplicitAny: result fixture
        result('x', 5, 100, 'u9') as any,
      ]),
    )

    const history = expectOk(
      await CrmGoalService.history('u1', 'ws1', { limit: 36 }),
    )

    expect(history.results.map((r) => r.id)).toEqual(['r4', 'r3', 'r2', 'r1'])
    expect(history.results[0].reached).toBe(true)
    expect(history.streak).toEqual({
      current: 2,
      best: 2,
      reached: 3,
      total: 4,
    })
    expect(history.perUser).toEqual([
      { userId: 'u1', name: 'Ana', current: 2, best: 2, reached: 3, total: 4 },
    ])
  })
})

describe('CrmGoalService.ranking()', () => {
  it('orders members by result and attaches the personal target', async () => {
    asRole('MEMBER')
    goals.listByWorkspace.mockResolvedValue(
      ok([
        row({
          metric: 'MEETINGS_DONE',
          ownerUserId: 'u2',
          target: 4,
          periodicity: 'MONTHLY',
        }),
      ]),
    )
    const spy = vi.fn().mockResolvedValue(
      new Map([
        ['u1', 2],
        ['u2', 6],
      ]),
    )
    const { GOAL_METRICS } = await import('@/src/lib/crm-goals/metrics')
    const original = GOAL_METRICS.MEETINGS_DONE.query
    GOAL_METRICS.MEETINGS_DONE.query = spy
    try {
      const ranking = expectOk(
        await CrmGoalService.ranking(
          'u1',
          'ws1',
          { metric: 'MEETINGS_DONE', periodicity: 'MONTHLY' },
          NOW,
        ),
      )
      expect(ranking.rows).toEqual([
        { userId: 'u2', name: 'Bia', achieved: 6, target: 4, pct: 150 },
        { userId: 'u1', name: 'Ana', achieved: 2, target: null, pct: null },
      ])
      expect(spy.mock.calls[0][1]).toMatchObject({
        workspaceId: 'ws1',
        from: new Date('2026-12-01T03:00:00.000Z'),
        to: new Date('2027-01-01T03:00:00.000Z'),
      })
    } finally {
      GOAL_METRICS.MEETINGS_DONE.query = original
    }
  })
})
