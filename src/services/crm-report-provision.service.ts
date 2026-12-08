import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import { ok, type Result } from '@/src/lib/result'
import { CrmReportEntryRepository } from '@/src/repositories/crm-report-entry.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'

/**
 * Default entries of CRM > Relatórios, provisioned per workspace. They are
 * system-owned: marked default, never deleted, only duplicated. The report
 * logic lives in code (src/lib/crm-reports/registry.ts); an entry is just the
 * workspace's door to it, so provisioning never copies data.
 */
export const DEFAULT_CRM_REPORT_ENTRIES = [
  { reportKey: 'campaigns', name: 'Campanhas' },
  { reportKey: 'sales-performance', name: 'Desempenho comercial' },
] as const

/**
 * Idempotent: creates the missing default entries and leaves the existing
 * ones (even renamed or soft-deleted duplicates) alone. Safe to call from
 * workspace creation, the module toggle, the backfill script and a lazy
 * self-heal of the hub. Concurrent calls converge on one entry per report
 * (partial unique index), the loser sees a conflict and counts it as present.
 */
export async function provisionCrmReports(
  workspaceId: string,
): Promise<Result<{ created: string[] }>> {
  const created: string[] = []

  for (const [position, entry] of DEFAULT_CRM_REPORT_ENTRIES.entries()) {
    const existing = await CrmReportEntryRepository.findSystem(
      workspaceId,
      entry.reportKey,
    )
    if (!existing.ok) return existing
    if (existing.value) continue

    const result = await CrmReportEntryRepository.create({
      workspaceId,
      reportKey: entry.reportKey,
      name: entry.name,
      isDefault: true,
      isSystem: true,
      position,
      filters: {},
      createdById: null,
    })
    if (!result.ok) {
      if (result.error.code === 'CONFLICT') continue
      return result
    }
    created.push(entry.reportKey)
    auditMutation({
      entity: 'crm_report',
      action: 'create',
      actorId: null,
      targetId: result.value.id,
      meta: { workspaceId, reportKey: entry.reportKey, system: true },
    })
  }

  return ok({ created })
}

/** Workspace creation: provisions only when the CRM is already on. */
export async function provisionCrmReportsIfCrmEnabled(
  workspaceId: string,
): Promise<void> {
  const enabled = await WorkspaceModuleAccessRepository.isEnabled(
    workspaceId,
    'CRM',
  )
  if (!enabled.ok || !enabled.value) return
  const result = await provisionCrmReports(workspaceId)
  if (!result.ok) {
    logger.error('workspace.crm_reports_provision_failed', {
      workspaceId,
      error: result.error,
    })
  }
}
