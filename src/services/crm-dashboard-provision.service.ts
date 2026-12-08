import type { Prisma } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import { ok, type Result } from '@/src/lib/result'
import { CrmDashboardRepository } from '@/src/repositories/crm-dashboard.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import {
  SYSTEM_CRM_DASHBOARDS,
  type SystemDashboardTemplate,
} from '@/src/services/crm-dashboard-system-templates'

/**
 * Default dashboards of CRM > Painéis ("Campanhas" and "Desempenho
 * comercial"), provisioned per workspace. A dashboard is created once per
 * template key (`settings.templateKey`): present, renamed or soft-deleted
 * ones are left alone, so provisioning is safe to repeat from the module
 * toggle, workspace creation and the backfill script.
 */
export const DEFAULT_CRM_DASHBOARD_KEYS = SYSTEM_CRM_DASHBOARDS.map(
  (template) => template.templateKey,
)

/** The owner (else an admin, else the oldest member) is the author on record. */
async function resolveAuthorId(
  workspaceId: string,
): Promise<Result<string | null>> {
  const members =
    await MembershipRepository.listWithUserByWorkspace(workspaceId)
  if (!members.ok) return members
  const author =
    members.value.find((member) => member.role === 'OWNER') ??
    members.value.find((member) => member.role === 'ADMIN') ??
    members.value[0]
  return ok(author?.userId ?? null)
}

/** Templates the workspace still lacks (deleted dashboards count as present). */
export async function missingCrmDashboardTemplates(
  workspaceId: string,
): Promise<Result<SystemDashboardTemplate[]>> {
  const missing: SystemDashboardTemplate[] = []
  for (const template of SYSTEM_CRM_DASHBOARDS) {
    const existing = await CrmDashboardRepository.findByTemplateKey(
      workspaceId,
      'CRM',
      template.templateKey,
    )
    if (!existing.ok) return existing
    if (!existing.value) missing.push(template)
  }
  return ok(missing)
}

export async function provisionCrmDashboards(
  workspaceId: string,
): Promise<Result<{ created: string[] }>> {
  const missing = await missingCrmDashboardTemplates(workspaceId)
  if (!missing.ok) return missing
  if (missing.value.length === 0) return ok({ created: [] })

  const author = await resolveAuthorId(workspaceId)
  if (!author.ok) return author
  if (!author.value) return ok({ created: [] })

  const created: string[] = []
  for (const template of missing.value) {
    const result = await CrmDashboardRepository.createWithWidgets({
      workspaceId,
      createdById: author.value,
      title: template.title,
      module: 'CRM',
      settings: {
        ...template.settings,
        templateKey: template.templateKey,
      } as Prisma.InputJsonValue,
      widgets: template.widgets.map((widget) => ({
        type: widget.type,
        x: widget.x,
        y: widget.y,
        w: widget.w,
        h: widget.h,
        page: widget.page,
        config: widget.config as Prisma.InputJsonValue,
      })),
    })
    if (!result.ok) return result
    created.push(template.templateKey)
    auditMutation({
      entity: 'crm_dashboard',
      action: 'create',
      actorId: null,
      targetId: result.value.id,
      meta: {
        workspaceId,
        templateKey: template.templateKey,
        system: true,
      },
    })
  }

  return ok({ created })
}

/** Workspace creation: provisions only when the CRM is already on. */
export async function provisionCrmDashboardsIfCrmEnabled(
  workspaceId: string,
): Promise<void> {
  const enabled = await WorkspaceModuleAccessRepository.isEnabled(
    workspaceId,
    'CRM',
  )
  if (!enabled.ok || !enabled.value) return
  const result = await provisionCrmDashboards(workspaceId)
  if (!result.ok) {
    logger.error('workspace.crm_dashboards_provision_failed', {
      workspaceId,
      error: result.error,
    })
  }
}
