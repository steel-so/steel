import { describe, expect, it } from 'vitest'
import {
  effectiveProbability,
  shouldWarnMissingCloseDate,
  weightedAmount,
} from '../crm-close-forecast'
import { followUpDueDate, isOverdueFollowUp } from '../crm-follow-up'

describe('followUpDueDate', () => {
  const from = new Date(2026, 11, 8, 15, 30)

  it('lands tomorrow at 09:00 local', () => {
    expect(followUpDueDate('tomorrow', from)).toEqual(
      new Date(2026, 11, 9, 9, 0, 0, 0),
    )
  })

  it('lands in 3 days and in 1 week at 09:00 local', () => {
    expect(followUpDueDate('in3days', from)).toEqual(
      new Date(2026, 11, 11, 9, 0, 0, 0),
    )
    expect(followUpDueDate('in1week', from)).toEqual(
      new Date(2026, 11, 15, 9, 0, 0, 0),
    )
  })

  it('rolls over the end of the month', () => {
    expect(followUpDueDate('in1week', new Date(2026, 11, 28, 10, 0))).toEqual(
      new Date(2027, 0, 4, 9, 0, 0, 0),
    )
  })

  it('does not mutate the reference date', () => {
    const ref = new Date(from)
    followUpDueDate('tomorrow', ref)
    expect(ref).toEqual(from)
  })
})

describe('isOverdueFollowUp', () => {
  const now = new Date('2026-12-08T12:00:00.000Z')

  it('flags an open follow-up past due', () => {
    expect(
      isOverdueFollowUp(
        { kind: 'FOLLOW_UP', status: 'TODO', dueDate: '2026-12-07T12:00:00Z' },
        now,
      ),
    ).toBe(true)
  })

  it('ignores done, future, undated and non follow-up tasks', () => {
    expect(
      isOverdueFollowUp(
        { kind: 'FOLLOW_UP', status: 'DONE', dueDate: '2026-12-07T12:00:00Z' },
        now,
      ),
    ).toBe(false)
    expect(
      isOverdueFollowUp(
        { kind: 'FOLLOW_UP', status: 'TODO', dueDate: '2026-12-09T12:00:00Z' },
        now,
      ),
    ).toBe(false)
    expect(
      isOverdueFollowUp(
        { kind: 'FOLLOW_UP', status: 'TODO', dueDate: null },
        now,
      ),
    ).toBe(false)
    expect(
      isOverdueFollowUp(
        { kind: 'TASK', status: 'TODO', dueDate: '2026-12-07T12:00:00Z' },
        now,
      ),
    ).toBe(false)
  })
})

describe('weighted value', () => {
  it('prefers the deal probability over the stage default', () => {
    expect(effectiveProbability(80, 50)).toBe(80)
    expect(effectiveProbability(null, 50)).toBe(50)
    expect(effectiveProbability(0, 50)).toBe(0)
  })

  it('weights the amount by the probability', () => {
    expect(weightedAmount(1000, 50)).toBe(500)
    expect(weightedAmount(333.33, 33)).toBe(110)
    expect(weightedAmount(null, 90)).toBe(0)
  })
})

describe('shouldWarnMissingCloseDate', () => {
  it('warns on a late-stage open deal without a date', () => {
    expect(
      shouldWarnMissingCloseDate({
        closeDate: null,
        probability: 60,
        stageCategory: 'OPEN',
      }),
    ).toBe(true)
  })

  it('stays quiet with a date, in an early stage or on closed deals', () => {
    expect(
      shouldWarnMissingCloseDate({ closeDate: '2026-12-31', probability: 90 }),
    ).toBe(false)
    expect(
      shouldWarnMissingCloseDate({ closeDate: null, probability: 20 }),
    ).toBe(false)
    expect(
      shouldWarnMissingCloseDate({
        closeDate: null,
        probability: 100,
        stageCategory: 'WON',
      }),
    ).toBe(false)
  })

  it('honours the workspace policy', () => {
    const deal = { closeDate: null, probability: 40 }
    expect(
      shouldWarnMissingCloseDate(deal, {
        warningEnabled: true,
        lateStageProbability: 30,
      }),
    ).toBe(true)
    expect(
      shouldWarnMissingCloseDate(deal, {
        warningEnabled: false,
        lateStageProbability: 30,
      }),
    ).toBe(false)
  })
})
