import { mean, RATIO_DIGITS } from './stats'

export interface GoalAttainmentRow {
  scope: 'USER' | 'TEAM'
  ownerUserId: string | null
  teamId: string | null
  /** Achieved / target in the goal's own period as a 0-1 ratio (may pass 1). */
  ratio: number
}

const average = (values: number[]): number | null =>
  mean(values, RATIO_DIGITS)

function averageBy(
  rows: readonly GoalAttainmentRow[],
  scope: GoalAttainmentRow['scope'],
  keyOf: (row: GoalAttainmentRow) => string | null,
): Map<string, number> {
  const grouped = new Map<string, number[]>()
  for (const row of rows) {
    const key = row.scope === scope ? keyOf(row) : null
    if (!key) continue
    const list = grouped.get(key) ?? []
    list.push(row.ratio)
    grouped.set(key, list)
  }
  const result = new Map<string, number>()
  for (const [key, list] of grouped) {
    const value = average(list)
    if (value !== null) result.set(key, value)
  }
  return result
}

export const attainmentByUser = (rows: readonly GoalAttainmentRow[]) =>
  averageBy(rows, 'USER', (row) => row.ownerUserId)

export const attainmentByTeam = (rows: readonly GoalAttainmentRow[]) =>
  averageBy(rows, 'TEAM', (row) => row.teamId)

/** Mean attainment of every goal in view; null with no goals. */
export function overallAttainment(
  rows: readonly GoalAttainmentRow[],
): number | null {
  return average(rows.map((row) => row.ratio))
}
