import { describe, expect, it } from 'vitest'
import {
  CreateCrmGoalSchema,
  CrmGoalHistoryQuerySchema,
  CrmGoalRankingQuerySchema,
  GoalAlertThresholdsSchema,
  ListCrmGoalsSchema,
  normalizeThresholds,
  UpdateCrmGoalSchema,
} from '../crm-goal.schema'

const base = { metric: 'SALES_WON', periodicity: 'MONTHLY', target: 10 }

describe('CreateCrmGoalSchema', () => {
  it('should default the scope to USER', () => {
    const parsed = CreateCrmGoalSchema.parse(base)
    expect(parsed.scope).toBe('USER')
  })

  it('should accept a TEAM goal with a team', () => {
    expect(
      CreateCrmGoalSchema.safeParse({ ...base, scope: 'TEAM', teamId: 't1' })
        .success,
    ).toBe(true)
  })

  it('should require the team of a TEAM goal', () => {
    const result = CreateCrmGoalSchema.safeParse({ ...base, scope: 'TEAM' })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.path).toEqual(['teamId'])
  })

  it('should reject a team on an individual goal', () => {
    const result = CreateCrmGoalSchema.safeParse({ ...base, teamId: 't1' })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe(
      'Meta individual não tem equipe',
    )
  })

  it('should require both ends of a custom interval', () => {
    const result = CreateCrmGoalSchema.safeParse({
      ...base,
      customStartsAt: '2026-01-01T00:00:00Z',
    })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe(
      'Informe o início e o fim do intervalo',
    )
  })

  it('should reject an interval that ends before it starts', () => {
    const result = CreateCrmGoalSchema.safeParse({
      ...base,
      customStartsAt: '2026-02-01T00:00:00Z',
      customEndsAt: '2026-01-01T00:00:00Z',
    })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe(
      'O fim deve ser depois do início',
    )
  })

  it('should accept a valid custom interval', () => {
    expect(
      CreateCrmGoalSchema.safeParse({
        ...base,
        customStartsAt: '2026-01-01T00:00:00Z',
        customEndsAt: '2026-02-01T00:00:00Z',
      }).success,
    ).toBe(true)
  })

  it('should reject a non positive or huge target', () => {
    expect(CreateCrmGoalSchema.safeParse({ ...base, target: 0 }).success).toBe(
      false,
    )
    expect(
      CreateCrmGoalSchema.safeParse({ ...base, target: 2_000_000_000 }).success,
    ).toBe(false)
  })
})

describe('UpdateCrmGoalSchema', () => {
  it('should reject an empty update', () => {
    expect(UpdateCrmGoalSchema.safeParse({}).success).toBe(false)
  })

  it('should accept any single field, including a null name', () => {
    expect(UpdateCrmGoalSchema.safeParse({ name: null }).success).toBe(true)
    expect(UpdateCrmGoalSchema.safeParse({ active: false }).success).toBe(true)
  })
})

describe('query schemas', () => {
  it('should default the list and history filters', () => {
    expect(ListCrmGoalsSchema.parse({})).toEqual({
      view: 'all',
      includeInactive: 'false',
    })
    expect(CrmGoalHistoryQuerySchema.parse({}).limit).toBe(36)
    expect(CrmGoalRankingQuerySchema.parse({ metric: 'MRR' }).periodicity).toBe(
      'MONTHLY',
    )
  })
})

describe('alert thresholds', () => {
  it('should validate the size and range of the thresholds', () => {
    expect(GoalAlertThresholdsSchema.safeParse([50, 100]).success).toBe(true)
    expect(GoalAlertThresholdsSchema.safeParse([]).success).toBe(false)
    expect(GoalAlertThresholdsSchema.safeParse([0]).success).toBe(false)
    expect(GoalAlertThresholdsSchema.safeParse([1.5]).success).toBe(false)
    expect(
      GoalAlertThresholdsSchema.safeParse([1, 2, 3, 4, 5, 6, 7]).success,
    ).toBe(false)
  })

  it('should de-duplicate and sort the thresholds', () => {
    expect(normalizeThresholds([80, 50, 80, 100])).toEqual([50, 80, 100])
  })
})
