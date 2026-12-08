import { logger } from '@/lib/axiom/logger'
import { databaseError, validationError } from '@/src/errors'
import { measureGoals } from '@/src/lib/crm-goals/evaluate'
import type { GoalDb } from '@/src/lib/crm-goals/metrics'
import { GOAL_TIME_ZONE, goalPeriodAt } from '@/src/lib/crm-goals/period'
import { buildSalesPerformance } from '@/src/lib/crm-reports/sales-performance/build'
import {
  FUNNEL_COLUMNS,
  SALES_REPORT_DESCRIPTION,
  SALES_REPORT_ID,
  SALES_REPORT_TITLE,
  TEAM_COLUMNS,
  USER_COLUMNS,
} from '@/src/lib/crm-reports/sales-performance/definitions'
import type { GoalAttainmentRow } from '@/src/lib/crm-reports/sales-performance/goals'
import {
  loadSalesData,
  type SalesReportDb,
} from '@/src/lib/crm-reports/sales-performance/queries'
import { ratio } from '@/src/lib/crm-reports/sales-performance/stats'
import {
  canSeeTeamTable,
  requestedUserIds,
  resolveVisibleUserIds,
} from '@/src/lib/crm-reports/sales-performance/visibility'
import type {
  ReportColumn,
  ReportDefinition,
  ReportFilters,
  ReportResult,
} from '@/src/lib/crm-reports/types'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { goalUserIds, toGoalSubject } from '@/src/mappers/crm-goal.mapper'
import {
  CrmGoalRepository,
  type CrmGoalWithRelations,
} from '@/src/repositories/crm-goal.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { assertModuleMember } from './authz'
import { CrmSettingsService } from './crm-settings.service'

export const SALES_REPORT_MAX_RANGE_DAYS = 800
export const SALES_REPORT_MAX_USER_ROWS = 200

export interface SalesReportTable {
  columns: ReportColumn[]
  rows: Record<string, unknown>[]
}

/** The report in the shared contract, plus the extra tables the page draws. */
export interface SalesPerformanceResult extends ReportResult {
  tables: {
    individual: SalesReportTable
    team: SalesReportTable
    funnel: SalesReportTable
  }
  scope: {
    /** The viewer is OWNER/ADMIN. */
    isManager: boolean
    /** Rows of other people are in the individual table. */
    seesEveryone: boolean
    /** The viewer sees the team table. */
    seesTeams: boolean
  }
  /** Datasets that hit a row cap: their numbers may be incomplete. */
  truncated: string[]
}

const DAY_MS = 24 * 60 * 60 * 1000

function relevantGoals(
  goals: CrmGoalWithRelations[],
  visibleUserIds: string[] | null,
  showTeams: boolean,
): CrmGoalWithRelations[] {
  return goals.filter((goal) => {
    if (goal.scope === 'USER') {
      return (
        !!goal.ownerUserId &&
        (!visibleUserIds || visibleUserIds.includes(goal.ownerUserId))
      )
    }
    if (!showTeams) return false
    return (
      !visibleUserIds ||
      goalUserIds(goal).some((userId) => visibleUserIds.includes(userId))
    )
  })
}

/** Each goal measured in its period that holds the end of the window (or now). */
async function measureAttainment(
  goals: CrmGoalWithRelations[],
  filters: ReportFilters,
  now: Date,
): Promise<GoalAttainmentRow[]> {
  if (goals.length === 0) return []
  const at = new Date(Math.min(filters.to.getTime() - 1, now.getTime()))
  const measures = await measureGoals(
    prisma as unknown as GoalDb,
    goals.map(toGoalSubject),
    now,
    (subject) => goalPeriodAt(subject, at),
  )
  return goals.flatMap((goal) => {
    const measure = measures.get(goal.id)
    if (!measure) return []
    return [
      {
        scope: goal.scope,
        ownerUserId: goal.ownerUserId,
        teamId: goal.teamId,
        ratio: ratio(measure.achieved, Number(goal.target)) ?? 0,
      },
    ]
  })
}

async function build(
  viewer: { actorId: string; isManager: boolean },
  workspaceId: string,
  filters: ReportFilters,
  now: Date,
): Promise<Result<SalesPerformanceResult>> {
  const { actorId, isManager } = viewer
  const span = filters.to.getTime() - filters.from.getTime()
  if (!(span > 0) || span > SALES_REPORT_MAX_RANGE_DAYS * DAY_MS) {
    return err(
      validationError(
        `Informe um período válido de até ${SALES_REPORT_MAX_RANGE_DAYS} dias`,
      ),
    )
  }

  const [settings, members, teams, goals] = await Promise.all([
    CrmSettingsService.resolve(workspaceId),
    MembershipRepository.listWithUserByWorkspace(workspaceId),
    CrmGoalRepository.listTeams(workspaceId),
    CrmGoalRepository.listByWorkspace(workspaceId),
  ])
  if (!settings.ok) return settings
  if (!members.ok) return members
  if (!teams.ok) return teams
  if (!goals.ok) return goals

  const visibility = settings.value.reportsMemberVisibility
  const visibleUserIds = resolveVisibleUserIds({
    isPrivileged: isManager,
    visibility,
    actorId,
    requested: requestedUserIds({
      userIds: filters.userIds,
      teamIds: filters.teamIds,
      teams: teams.value,
    }),
  })
  const showTeams = canSeeTeamTable({ isPrivileged: isManager, visibility })

  const users = members.value
    .filter(
      (member) => !visibleUserIds || visibleUserIds.includes(member.userId),
    )
    .slice(0, SALES_REPORT_MAX_USER_ROWS)
    .map((member) => ({
      id: member.userId,
      name: member.user.name || member.user.email,
    }))

  let dataset: Awaited<ReturnType<typeof loadSalesData>>
  let attainment: GoalAttainmentRow[]
  try {
    ;[dataset, attainment] = await Promise.all([
      loadSalesData(prisma as unknown as SalesReportDb, {
        workspaceId,
        filters,
        userIds: visibleUserIds,
        now,
      }),
      measureAttainment(
        relevantGoals(goals.value, visibleUserIds, showTeams),
        filters,
        now,
      ),
    ])
  } catch (error) {
    logger.error('sales performance report failed', {
      workspaceId,
      error: error instanceof Error ? error.message : String(error),
    })
    return err(databaseError('Failed to build the sales performance report'))
  }

  const { truncated, ...data } = dataset
  const built = buildSalesPerformance({
    ...data,
    from: filters.from,
    to: filters.to,
    timeZone: GOAL_TIME_ZONE,
    users,
    teams: teams.value,
    showTeams,
    goals: attainment,
  })

  return ok({
    id: SALES_REPORT_ID,
    title: SALES_REPORT_TITLE,
    generatedAt: now.toISOString(),
    filters,
    kpis: built.kpis,
    columns: USER_COLUMNS,
    rows: built.userRows,
    series: built.series,
    tables: {
      individual: { columns: USER_COLUMNS, rows: built.userRows },
      team: { columns: TEAM_COLUMNS, rows: built.teamRows },
      funnel: { columns: FUNNEL_COLUMNS, rows: built.funnel.rows },
    },
    scope: {
      isManager,
      seesEveryone: isManager || visibility === 'ALL',
      seesTeams: showTeams,
    },
    truncated,
  })
}

export const CrmReportSalesService = {
  async run(
    actorId: string,
    workspaceId: string,
    filters: ReportFilters,
    now: Date = new Date(),
  ): Promise<Result<SalesPerformanceResult>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'reports',
      action: 'VIEW',
    })
    if (!membership.ok) return membership
    return build(
      { actorId, isManager: membership.value.isPrivileged },
      workspaceId,
      filters,
      now,
    )
  },

  /**
   * The whole-team view for a workspace that was already authorized (the
   * TV link of a dashboard): nobody's rows are hidden.
   */
  runForWorkspace(
    workspaceId: string,
    filters: ReportFilters,
    now: Date = new Date(),
  ): Promise<Result<SalesPerformanceResult>> {
    return build({ actorId: '', isManager: true }, workspaceId, filters, now)
  },
}

export const salesPerformanceReport: ReportDefinition = {
  id: SALES_REPORT_ID,
  title: SALES_REPORT_TITLE,
  description: SALES_REPORT_DESCRIPTION,
  run: (workspaceId, actorId, filters) =>
    CrmReportSalesService.run(actorId, workspaceId, filters),
}
