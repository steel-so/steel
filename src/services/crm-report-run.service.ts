import { auditMutation } from '@/lib/axiom/audit'
import { crmReportNotFound, crmReportTooLarge } from '@/src/errors'
import {
  exportReport,
  REPORT_EXPORT_MAX_ROWS,
  type ReportExportFile,
  type ReportExportFormat,
} from '@/src/lib/crm-reports/export'
import {
  parseReportFilters,
  pickFilterParams,
  type SerializedReportFilters,
} from '@/src/lib/crm-reports/filters'
import { findCrmReport } from '@/src/lib/crm-reports/registry'
import type { ReportResult } from '@/src/lib/crm-reports/types'
import { err, ok, type Result } from '@/src/lib/result'
import { CrmReportLookupRepository } from '@/src/repositories/crm-report-lookup.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { assertModuleMember } from './authz'

async function runReport(
  actorId: string,
  workspaceId: string,
  reportKey: string,
  params: SerializedReportFilters,
  now: Date,
): Promise<Result<ReportResult>> {
  const access = await assertModuleMember(actorId, workspaceId, 'CRM', {
    resource: 'reports',
    action: 'VIEW',
  })
  if (!access.ok) return access

  const definition = findCrmReport(reportKey)
  if (!definition) return err(crmReportNotFound())

  const filters = parseReportFilters(pickFilterParams(params), now)
  if (!filters.ok) return filters

  return definition.run(workspaceId, actorId, filters.value)
}

/** Ids of the filters shown by name in the files (campaigns, people, teams, products). */
async function filterNames(
  workspaceId: string,
  result: ReportResult,
): Promise<Record<string, string>> {
  const { filters } = result
  const [lookup, members] = await Promise.all([
    CrmReportLookupRepository.names(workspaceId, {
      campaignIds: filters.campaignIds,
      teamIds: filters.teamIds,
      productIds: filters.productIds,
    }),
    filters.userIds?.length
      ? MembershipRepository.listWithUserByWorkspace(workspaceId)
      : null,
  ])
  const names: Record<string, string> = lookup.ok ? lookup.value : {}
  if (members?.ok) {
    for (const member of members.value) {
      names[member.user.id] = member.user.name || member.user.email
    }
  }
  return names
}

export const CrmReportRunService = {
  /**
   * Runs a registered report for the current filters (serialized as in the
   * URL: `period` or `from`/`to`, plus comma-separated lists). Needs CRM
   * reports view.
   */
  async run(
    actorId: string,
    workspaceId: string,
    reportKey: string,
    params: SerializedReportFilters,
    now: Date = new Date(),
  ): Promise<Result<ReportResult>> {
    return runReport(actorId, workspaceId, reportKey, params, now)
  },

  /**
   * Same run, rendered as a download. Refuses results over the row cap of
   * the format with `CRM_REPORT_TOO_LARGE` instead of building a file that
   * would exhaust the server. Audited: an export takes data out.
   */
  async export(
    actorId: string,
    workspaceId: string,
    reportKey: string,
    params: SerializedReportFilters,
    format: ReportExportFormat,
    now: Date = new Date(),
  ): Promise<Result<ReportExportFile>> {
    const result = await runReport(actorId, workspaceId, reportKey, params, now)
    if (!result.ok) return result

    const limit = REPORT_EXPORT_MAX_ROWS[format]
    if (result.value.rows.length > limit) {
      auditMutation({
        entity: 'crm_report',
        action: 'export',
        actorId,
        targetId: reportKey,
        outcome: 'failure',
        reason: 'too_large',
        meta: { workspaceId, format, rows: result.value.rows.length },
      })
      return err(
        crmReportTooLarge(
          `O relatório tem ${result.value.rows.length} linhas e o limite para ${format.toUpperCase()} é ${limit}. Reduza o período ou aplique filtros.`,
        ),
      )
    }

    const names = await filterNames(workspaceId, result.value)
    const file = await exportReport(result.value, format, { names })

    auditMutation({
      entity: 'crm_report',
      action: 'export',
      actorId,
      targetId: reportKey,
      meta: { workspaceId, format, rows: result.value.rows.length },
    })
    return ok(file)
  },
}
