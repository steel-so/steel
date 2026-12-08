import { describe, expect, it } from 'vitest'
import {
  attainmentByTeam,
  attainmentByUser,
  type GoalAttainmentRow,
  overallAttainment,
} from '../crm-reports/sales-performance/goals'
import {
  canSeeTeamTable,
  requestedUserIds,
  resolveVisibleUserIds,
} from '../crm-reports/sales-performance/visibility'

const teams = [
  { id: 't1', memberIds: ['a', 'b'] },
  { id: 't2', memberIds: ['b', 'c'] },
]

describe('requestedUserIds', () => {
  it('should ask for no restriction without filters', () => {
    expect(requestedUserIds({ teams })).toBeNull()
    expect(requestedUserIds({ userIds: [], teamIds: [], teams })).toBeNull()
  })

  it('should take the members of the chosen teams', () => {
    const ids = requestedUserIds({ teamIds: ['t1', 't2'], teams }) ?? []
    expect([...ids].sort()).toEqual(['a', 'b', 'c'])
  })

  it('should take the chosen users as they are', () => {
    expect(requestedUserIds({ userIds: ['x'], teams })).toEqual(['x'])
  })

  it('should intersect users with teams when both are set', () => {
    expect(
      requestedUserIds({ userIds: ['a', 'c'], teamIds: ['t1'], teams }),
    ).toEqual(['a'])
  })

  it('should end empty for a team that does not exist', () => {
    expect(requestedUserIds({ teamIds: ['nope'], teams })).toEqual([])
  })
})

describe('resolveVisibleUserIds', () => {
  const base = { actorId: 'me', requested: null }

  it('should show everyone to a manager', () => {
    expect(
      resolveVisibleUserIds({
        ...base,
        isPrivileged: true,
        visibility: 'OWN',
      }),
    ).toBeNull()
  })

  it('should keep the requested users for a manager', () => {
    expect(
      resolveVisibleUserIds({
        isPrivileged: true,
        visibility: 'OWN',
        actorId: 'me',
        requested: ['a', 'b'],
      }),
    ).toEqual(['a', 'b'])
  })

  it('should limit a member to themselves by default', () => {
    expect(
      resolveVisibleUserIds({
        ...base,
        isPrivileged: false,
        visibility: 'OWN',
      }),
    ).toEqual(['me'])
  })

  it('should show nothing to a member who asks for someone else', () => {
    expect(
      resolveVisibleUserIds({
        isPrivileged: false,
        visibility: 'OWN',
        actorId: 'me',
        requested: ['a'],
      }),
    ).toEqual([])
  })

  it('should keep a member on their own row when they ask for themselves', () => {
    expect(
      resolveVisibleUserIds({
        isPrivileged: false,
        visibility: 'OWN',
        actorId: 'me',
        requested: ['me', 'a'],
      }),
    ).toEqual(['me'])
  })

  it('should show everyone to a member when the manager enabled it', () => {
    expect(
      resolveVisibleUserIds({
        ...base,
        isPrivileged: false,
        visibility: 'ALL',
      }),
    ).toBeNull()
    expect(
      resolveVisibleUserIds({
        isPrivileged: false,
        visibility: 'ALL',
        actorId: 'me',
        requested: ['a'],
      }),
    ).toEqual(['a'])
  })
})

describe('canSeeTeamTable', () => {
  it('should hide the team table from a member limited to their own row', () => {
    expect(canSeeTeamTable({ isPrivileged: false, visibility: 'OWN' })).toBe(
      false,
    )
    expect(canSeeTeamTable({ isPrivileged: false, visibility: 'ALL' })).toBe(
      true,
    )
    expect(canSeeTeamTable({ isPrivileged: true, visibility: 'OWN' })).toBe(
      true,
    )
  })
})

describe('goal attainment', () => {
  const rows: GoalAttainmentRow[] = [
    { scope: 'USER', ownerUserId: 'a', teamId: null, pct: 80 },
    { scope: 'USER', ownerUserId: 'a', teamId: null, pct: 121 },
    { scope: 'USER', ownerUserId: 'b', teamId: null, pct: 50 },
    { scope: 'TEAM', ownerUserId: null, teamId: 't1', pct: 60 },
    { scope: 'TEAM', ownerUserId: null, teamId: 't1', pct: 100 },
  ]

  it('should average the personal goals of each user (and pass 100)', () => {
    expect([...attainmentByUser(rows)]).toEqual([
      ['a', 101],
      ['b', 50],
    ])
  })

  it('should average the goals of each team', () => {
    expect([...attainmentByTeam(rows)]).toEqual([['t1', 80]])
  })

  it('should average every goal in view', () => {
    expect(overallAttainment(rows)).toBe(82)
  })

  it('should have no attainment without goals', () => {
    expect(overallAttainment([])).toBeNull()
    expect(attainmentByUser([]).size).toBe(0)
  })

  it('should count a goal that was not reached as zero, not as missing', () => {
    expect(
      attainmentByUser([
        { scope: 'USER', ownerUserId: 'a', teamId: null, pct: 0 },
      ]).get('a'),
    ).toBe(0)
  })
})
