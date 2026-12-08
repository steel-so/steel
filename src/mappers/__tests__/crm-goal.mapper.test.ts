import { describe, expect, it } from 'vitest'
import {
  goalUserIds,
  toGoalDTO,
  toGoalSubject,
  toProgressDTO,
  toResultDTO,
} from '../crm-goal.mapper'

const date = new Date('2026-01-02T03:04:05.000Z')
const iso = date.toISOString()

const goal = (over: Record<string, unknown> = {}) =>
  ({
    id: 'g1',
    workspaceId: 'w1',
    name: 'Meta',
    metric: 'WON_VALUE',
    scope: 'USER',
    ownerUserId: 'u1',
    owner: { name: 'Ana', email: 'ana@x.com' },
    teamId: null,
    team: null,
    periodicity: 'MONTHLY',
    target: '100',
    customStartsAt: null,
    customEndsAt: null,
    active: true,
    legacyQuotaId: null,
    createdById: 'u0',
    createdAt: date,
    updatedAt: date,
    ...over,
  }) as never

const teamGoal = (over: Record<string, unknown> = {}) =>
  goal({
    scope: 'TEAM',
    ownerUserId: null,
    owner: null,
    teamId: 't1',
    team: { name: 'Time', members: [{ userId: 'a' }, { userId: 'b' }] },
    ...over,
  })

describe('toGoalDTO', () => {
  it('maps a user goal', () => {
    const dto = toGoalDTO(goal(), true)
    expect(dto).toMatchObject({
      ownerName: 'Ana',
      teamName: null,
      target: 100,
      customStartsAt: null,
      customEndsAt: null,
      createdAt: iso,
      canManage: true,
    })
  })

  it('falls back to the e-mail and maps team and custom dates', () => {
    const dto = toGoalDTO(
      teamGoal({
        owner: { name: '', email: 'ana@x.com' },
        customStartsAt: date,
        customEndsAt: date,
      }),
      false,
    )
    expect(dto.ownerName).toBe('ana@x.com')
    expect(dto.teamName).toBe('Time')
    expect(dto.customStartsAt).toBe(iso)
    expect(dto.customEndsAt).toBe(iso)
    expect(dto.canManage).toBe(false)
  })

  it('has no owner name without an owner', () => {
    expect(toGoalDTO(goal({ owner: null }), false).ownerName).toBeNull()
  })
})

describe('goalUserIds', () => {
  it('lists team members', () => {
    expect(goalUserIds(teamGoal())).toEqual(['a', 'b'])
  })

  it('is empty for a team goal without a team', () => {
    expect(goalUserIds(teamGoal({ team: null }))).toEqual([])
  })

  it('lists the owner of a user goal', () => {
    expect(goalUserIds(goal())).toEqual(['u1'])
    expect(goalUserIds(goal({ ownerUserId: null }))).toEqual([])
  })
})

describe('toGoalSubject', () => {
  it('builds the evaluation subject', () => {
    expect(toGoalSubject(goal())).toEqual({
      id: 'g1',
      workspaceId: 'w1',
      metric: 'WON_VALUE',
      periodicity: 'MONTHLY',
      customStartsAt: null,
      customEndsAt: null,
      userIds: ['u1'],
    })
  })
})

describe('toProgressDTO', () => {
  const period = {
    start: new Date('2026-01-01T00:00:00Z'),
    end: new Date('2026-02-01T00:00:00Z'),
  }
  const now = new Date('2026-01-16T12:00:00Z')

  it('has no contributors for a user goal', () => {
    const dto = toProgressDTO({
      goal: goal(),
      canManage: true,
      period,
      achieved: 50,
      byUser: new Map(),
      names: new Map(),
      now,
    })
    expect(dto.pct).toBe(50)
    expect(dto.remaining).toBe(50)
    expect(dto.contributors).toEqual([])
    expect(dto.periodStart).toBe(period.start.toISOString())
    expect(dto.periodEnd).toBe(period.end.toISOString())
    expect(typeof dto.timeRemainingLabel).toBe('string')
  })

  it('ranks team contributors and defaults names and amounts', () => {
    const dto = toProgressDTO({
      goal: teamGoal(),
      canManage: false,
      period,
      achieved: 30,
      byUser: new Map([['b', 20]]),
      names: new Map([['a', 'Ana']]),
      now,
    })
    expect(dto.contributors).toEqual([
      { userId: 'b', name: 'Membro', achieved: 20 },
      { userId: 'a', name: 'Ana', achieved: 0 },
    ])
  })
})

describe('toResultDTO', () => {
  const result = (pct: number) =>
    ({
      id: 'r1',
      goalId: 'g1',
      metric: 'WON_VALUE',
      periodStart: date,
      periodEnd: date,
      target: '100',
      achieved: '120',
      pct,
      closedAt: date,
    }) as never

  it('flags reached goals at 100 percent or more', () => {
    expect(toResultDTO(result(100))).toMatchObject({
      target: 100,
      achieved: 120,
      reached: true,
      closedAt: iso,
    })
  })

  it('flags unreached goals', () => {
    expect(toResultDTO(result(99)).reached).toBe(false)
  })
})
