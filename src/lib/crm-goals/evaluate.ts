import {
  GOAL_METRICS,
  type GoalDb,
  type GoalMetricKey,
  type GoalMetricValues,
  totalOf,
} from './metrics'
import { type GoalPeriod, type GoalPeriodSource, goalPeriodAt } from './period'

export interface GoalSubject extends GoalPeriodSource {
  id: string
  workspaceId: string
  metric: GoalMetricKey
  /** Users whose work counts: the owner, or every member of the team. */
  userIds: string[]
}

export interface GoalMeasure {
  period: GoalPeriod
  achieved: number
  /** Per user, for team goals. */
  byUser: GoalMetricValues
}

/**
 * Measures goals in their period at `at` (or in the period `periodOf`
 * returns). Goals that share workspace, metric and window share one query
 * over the union of their users, so cost grows with the number of distinct
 * (metric, window) pairs, not with the number of goals.
 */
export async function measureGoals(
  db: GoalDb,
  goals: GoalSubject[],
  now: Date,
  periodOf: (goal: GoalSubject) => GoalPeriod = (goal) =>
    goalPeriodAt(goal, now),
): Promise<Map<string, GoalMeasure>> {
  const groups = new Map<
    string,
    {
      workspaceId: string
      metric: GoalMetricKey
      period: GoalPeriod
      goals: { goal: GoalSubject; period: GoalPeriod }[]
    }
  >()

  for (const goal of goals) {
    const period = periodOf(goal)
    const key = [
      goal.workspaceId,
      goal.metric,
      period.start.getTime(),
      period.end.getTime(),
    ].join('|')
    const group = groups.get(key) ?? {
      workspaceId: goal.workspaceId,
      metric: goal.metric,
      period,
      goals: [],
    }
    group.goals.push({ goal, period })
    groups.set(key, group)
  }

  const measures = new Map<string, GoalMeasure>()
  await Promise.all(
    Array.from(groups.values()).map(async (group) => {
      const userIds = Array.from(
        new Set(group.goals.flatMap(({ goal }) => goal.userIds)),
      )
      const values =
        userIds.length === 0
          ? new Map<string, number>()
          : await GOAL_METRICS[group.metric].query(db, {
              workspaceId: group.workspaceId,
              userIds,
              from: group.period.start,
              to: group.period.end,
              now,
            })
      for (const { goal, period } of group.goals) {
        measures.set(goal.id, {
          period,
          achieved: totalOf(values, goal.userIds),
          byUser: values,
        })
      }
    }),
  )
  return measures
}
