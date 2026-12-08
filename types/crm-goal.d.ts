import type { GoalMetricKey } from '@/src/lib/crm-goals/metrics'
import type { GoalPeriodicity } from '@/src/lib/crm-goals/period'
import type { GoalPace } from '@/src/lib/crm-goals/progress'

export type CrmGoalScopeDTO = 'USER' | 'TEAM'

export interface CrmGoalDTO {
  id: string
  workspaceId: string
  name: string | null
  metric: GoalMetricKey
  scope: CrmGoalScopeDTO
  ownerUserId: string | null
  ownerName: string | null
  teamId: string | null
  teamName: string | null
  periodicity: GoalPeriodicity
  target: number
  customStartsAt: string | null
  customEndsAt: string | null
  active: boolean
  /** The quota this goal replaced, when it came from one. */
  legacyQuotaId: string | null
  createdById: string
  createdAt: string
  updatedAt: string
  /** The viewer may edit or delete it (OWNER/ADMIN, or the owner of a personal goal). */
  canManage: boolean
}

export interface CrmGoalContributorDTO {
  userId: string
  name: string
  achieved: number
}

export interface CrmGoalProgressDTO extends CrmGoalDTO {
  periodStart: string
  periodEnd: string
  achieved: number
  /** Whole percent; may pass 100. */
  pct: number
  remaining: number
  /** Share of the period already elapsed, 0-100. */
  elapsedPct: number
  msRemaining: number
  daysRemaining: number
  hoursRemaining: number
  timeRemainingLabel: string
  pace: GoalPace
  /** Members of a team goal, best first; empty for personal goals. */
  contributors: CrmGoalContributorDTO[]
}

export interface CrmGoalPeriodResultDTO {
  id: string
  goalId: string
  metric: GoalMetricKey
  periodStart: string
  periodEnd: string
  target: number
  achieved: number
  pct: number
  reached: boolean
  closedAt: string
}

export interface CrmGoalStreakDTO {
  /** Consecutive reached periods ending at the latest closed one. */
  current: number
  best: number
  reached: number
  total: number
}

export interface CrmGoalUserHistoryDTO extends CrmGoalStreakDTO {
  userId: string
  name: string
}

export interface CrmGoalHistoryDTO {
  results: CrmGoalPeriodResultDTO[]
  /** Streak of the requested goal, or over all results when none. */
  streak: CrmGoalStreakDTO
  /** One row per owner of a personal goal, best streak first. */
  perUser: CrmGoalUserHistoryDTO[]
}

export interface CrmGoalRankingRowDTO {
  userId: string
  name: string
  achieved: number
  /** The member's personal goal for this metric and period, if any. */
  target: number | null
  pct: number | null
}

export interface CrmGoalRankingDTO {
  metric: GoalMetricKey
  periodicity: GoalPeriodicity
  periodStart: string
  periodEnd: string
  rows: CrmGoalRankingRowDTO[]
}

export interface CrmGoalTeamOptionDTO {
  id: string
  name: string
  memberIds: string[]
}
