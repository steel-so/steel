import { describe, expect, it, vi } from 'vitest'
import {
  normalizeStrategyOrder,
  pickPortfolioOwner,
  pickProductOwner,
  pickRoundRobinUser,
  type RotationRow,
  resolveOwnerByOrder,
} from '../crm-opportunity-owner'

describe('normalizeStrategyOrder()', () => {
  it('should drop duplicates and unknown values keeping the first order', () => {
    expect(
      normalizeStrategyOrder(['PRODUCT', 'X', 'PORTFOLIO', 'PRODUCT']),
    ).toEqual(['PRODUCT', 'PORTFOLIO'])
  })
})

describe('resolveOwnerByOrder()', () => {
  it('should return null for an empty order (manual only)', async () => {
    expect(await resolveOwnerByOrder([], { PORTFOLIO: () => 'u1' })).toBeNull()
  })

  it('should let the first rule that yields an owner win', async () => {
    const result = await resolveOwnerByOrder(
      ['PORTFOLIO', 'PRODUCT', 'ROUND_ROBIN'],
      {
        PORTFOLIO: () => null,
        PRODUCT: async () => 'u-product',
        ROUND_ROBIN: () => 'u-rr',
      },
    )
    expect(result).toEqual({ ownerId: 'u-product', strategy: 'PRODUCT' })
  })

  it('should respect the configured order', async () => {
    const result = await resolveOwnerByOrder(['ROUND_ROBIN', 'PORTFOLIO'], {
      PORTFOLIO: () => 'u-portfolio',
      ROUND_ROBIN: () => 'u-rr',
    })
    expect(result?.strategy).toBe('ROUND_ROBIN')
  })

  it('should not evaluate later rules once one wins', async () => {
    const rotation = vi.fn(() => 'u-rr')
    await resolveOwnerByOrder(['PORTFOLIO', 'ROUND_ROBIN'], {
      PORTFOLIO: () => 'u-portfolio',
      ROUND_ROBIN: rotation,
    })
    expect(rotation).not.toHaveBeenCalled()
  })

  it('should return null when no rule yields an owner', async () => {
    expect(
      await resolveOwnerByOrder(['PORTFOLIO', 'PRODUCT'], {
        PORTFOLIO: () => null,
      }),
    ).toBeNull()
  })
})

describe('pickPortfolioOwner()', () => {
  it('should prefer the company over the contact company', () => {
    expect(
      pickPortfolioOwner({
        companyAccountOwnerId: 'a',
        contactCompanyAccountOwnerId: 'b',
      }),
    ).toBe('a')
  })

  it('should inherit from the contact company when the company has no owner', () => {
    expect(
      pickPortfolioOwner({
        companyAccountOwnerId: null,
        contactCompanyAccountOwnerId: 'b',
      }),
    ).toBe('b')
  })

  it('should return null without any account owner', () => {
    expect(pickPortfolioOwner({})).toBeNull()
  })
})

describe('pickProductOwner()', () => {
  const owners = new Map<string, string | null>([
    ['p1', null],
    ['p2', 'u2'],
    ['p3', 'u3'],
  ])

  it('should use the first product that has an owner', () => {
    expect(pickProductOwner(['p1', 'p2', 'p3'], owners)).toBe('u2')
  })

  it('should return null for unknown products or none', () => {
    expect(pickProductOwner(['zzz'], owners)).toBeNull()
    expect(pickProductOwner([], owners)).toBeNull()
  })
})

describe('pickRoundRobinUser()', () => {
  const at = (n: number) => new Date(2026, 0, n)

  it('should pick a never-assigned user first', () => {
    const rows: RotationRow[] = [
      { userId: 'a', lastAssignedAt: at(1), assignedCount: 1 },
    ]
    expect(pickRoundRobinUser(['a', 'b'], rows)).toBe('b')
  })

  it('should pick the least recently assigned user', () => {
    const rows: RotationRow[] = [
      { userId: 'a', lastAssignedAt: at(3), assignedCount: 2 },
      { userId: 'b', lastAssignedAt: at(1), assignedCount: 5 },
      { userId: 'c', lastAssignedAt: at(2), assignedCount: 1 },
    ]
    expect(pickRoundRobinUser(['a', 'b', 'c'], rows)).toBe('b')
  })

  it('should break ties by assigned count then by id', () => {
    const rows: RotationRow[] = [
      { userId: 'a', lastAssignedAt: at(1), assignedCount: 4 },
      { userId: 'b', lastAssignedAt: at(1), assignedCount: 2 },
    ]
    expect(pickRoundRobinUser(['a', 'b'], rows)).toBe('b')
    expect(pickRoundRobinUser(['y', 'x'], [])).toBe('x')
  })

  it('should ignore rows of users that are not eligible (skipping inactive)', () => {
    const rows: RotationRow[] = [
      { userId: 'gone', lastAssignedAt: null, assignedCount: 0 },
      { userId: 'a', lastAssignedAt: at(1), assignedCount: 1 },
    ]
    expect(pickRoundRobinUser(['a'], rows)).toBe('a')
  })

  it('should return null with nobody eligible', () => {
    expect(pickRoundRobinUser([], [])).toBeNull()
  })

  it('should share assignments evenly over a long run', () => {
    const users = ['a', 'b', 'c']
    const state = new Map<string, RotationRow>()
    const counts: Record<string, number> = { a: 0, b: 0, c: 0 }
    for (let i = 1; i <= 30; i++) {
      const picked = pickRoundRobinUser(users, [...state.values()]) as string
      counts[picked]++
      state.set(picked, {
        userId: picked,
        lastAssignedAt: new Date(2026, 0, 1, 0, 0, i),
        assignedCount: (state.get(picked)?.assignedCount ?? 0) + 1,
      })
    }
    expect(counts).toEqual({ a: 10, b: 10, c: 10 })
  })
})
