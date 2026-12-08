import type { Prisma } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { crmReportNotFound, crmReportProtected } from '@/src/errors'
import { CRM_LEAD_STAGE_LABELS, CRM_LEAD_STAGES } from '@/src/lib/crm-funnel'
import { LEAD_ORIGINS } from '@/src/lib/crm-lead-origin'
import {
  parseReportFilters,
  pickFilterParams,
} from '@/src/lib/crm-reports/filters'
import { findCrmReport } from '@/src/lib/crm-reports/registry'
import { err, ok, type Result } from '@/src/lib/result'
import {
  toCrmReportEntryDTO,
  toCrmReportSavedViewDTO,
} from '@/src/mappers/crm-report-entry.mapper'
import { CrmReportEntryRepository } from '@/src/repositories/crm-report-entry.repository'
import { CrmReportLookupRepository } from '@/src/repositories/crm-report-lookup.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import type {
  DuplicateCrmReportEntryDTO,
  SaveCrmReportViewDTO,
} from '@/src/schemas/crm-report-hub.schema'
import type {
  CrmReportEntryDTO,
  CrmReportFilterOptionsDTO,
  CrmReportSavedViewDTO,
} from '@/types/crm-report-hub'
import { assertModuleMember } from './authz'
import { provisionCrmReports } from './crm-report-provision.service'

const authorize = (
  actorId: string,
  workspaceId: string,
  action: 'VIEW' | 'CREATE' | 'DELETE',
) =>
  assertModuleMember(actorId, workspaceId, 'CRM', {
    resource: 'reports',
    action,
  })

/** The hub of CRM > Relatórios: its entries, the filter options and the saved views. */
export const CrmReportHubService = {
  /**
   * Entries of the workspace, default ones first. The default entries are
   * (re)provisioned on the way, so a workspace that missed the backfill
   * heals the first time someone opens the hub.
   */
  async list(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<CrmReportEntryDTO[]>> {
    const access = await authorize(actorId, workspaceId, 'VIEW')
    if (!access.ok) return access

    const provisioned = await provisionCrmReports(workspaceId)
    if (!provisioned.ok) return provisioned

    const entries = await CrmReportEntryRepository.listByWorkspace(workspaceId)
    if (!entries.ok) return entries

    return ok(
      entries.value.flatMap((entry) => {
        const definition = findCrmReport(entry.reportKey)
        return definition ? [toCrmReportEntryDTO(entry, definition)] : []
      }),
    )
  },

  async duplicate(
    actorId: string,
    workspaceId: string,
    entryId: string,
    dto: DuplicateCrmReportEntryDTO,
  ): Promise<Result<CrmReportEntryDTO>> {
    const access = await authorize(actorId, workspaceId, 'CREATE')
    if (!access.ok) return access

    const source = await CrmReportEntryRepository.findById(workspaceId, entryId)
    if (!source.ok) return source
    const definition = source.value && findCrmReport(source.value.reportKey)
    if (!source.value || !definition) return err(crmReportNotFound())

    const position = await CrmReportEntryRepository.nextPosition(workspaceId)
    if (!position.ok) return position

    const created = await CrmReportEntryRepository.create({
      workspaceId,
      reportKey: source.value.reportKey,
      name: dto.name ?? `${source.value.name} (cópia)`,
      isDefault: false,
      isSystem: false,
      position: position.value,
      filters: (source.value.filters ?? {}) as Prisma.InputJsonValue,
      createdById: actorId,
    })
    if (!created.ok) return created

    auditMutation({
      entity: 'crm_report',
      action: 'duplicate',
      actorId,
      targetId: created.value.id,
      meta: { workspaceId, sourceId: entryId },
    })
    return ok(toCrmReportEntryDTO(created.value, definition))
  },

  async remove(
    actorId: string,
    workspaceId: string,
    entryId: string,
  ): Promise<Result<void>> {
    const access = await authorize(actorId, workspaceId, 'DELETE')
    if (!access.ok) return access

    const entry = await CrmReportEntryRepository.findById(workspaceId, entryId)
    if (!entry.ok) return entry
    if (!entry.value) return err(crmReportNotFound())
    if (entry.value.isSystem) return err(crmReportProtected())

    const removed = await CrmReportEntryRepository.softDelete(entry.value.id)
    if (!removed.ok) return removed

    auditMutation({
      entity: 'crm_report',
      action: 'delete',
      actorId,
      targetId: entry.value.id,
      meta: { workspaceId },
    })
    return ok(undefined)
  },

  async filterOptions(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<CrmReportFilterOptionsDTO>> {
    const access = await authorize(actorId, workspaceId, 'VIEW')
    if (!access.ok) return access

    const [raw, members] = await Promise.all([
      CrmReportLookupRepository.filterOptions(workspaceId),
      MembershipRepository.listWithUserByWorkspace(workspaceId),
    ])
    if (!raw.ok) return raw
    if (!members.ok) return members

    return ok({
      campaigns: raw.value.campaigns,
      teams: raw.value.teams,
      products: raw.value.products,
      segments: raw.value.segments,
      users: members.value.map((member) => ({
        id: member.user.id,
        name: member.user.name || member.user.email,
      })),
      origins: [...LEAD_ORIGINS],
      stages: CRM_LEAD_STAGES.map((value) => ({
        value,
        label: CRM_LEAD_STAGE_LABELS[value],
      })),
    })
  },

  /** The filters this user last applied to a report, if any. */
  async getSavedView(
    actorId: string,
    workspaceId: string,
    reportKey: string,
  ): Promise<Result<CrmReportSavedViewDTO | null>> {
    const access = await authorize(actorId, workspaceId, 'VIEW')
    if (!access.ok) return access
    if (!findCrmReport(reportKey)) return err(crmReportNotFound())

    const view = await CrmReportEntryRepository.findSavedView(
      workspaceId,
      actorId,
      reportKey,
    )
    if (!view.ok) return view
    return ok(view.value ? toCrmReportSavedViewDTO(view.value) : null)
  },

  async saveView(
    actorId: string,
    workspaceId: string,
    reportKey: string,
    dto: SaveCrmReportViewDTO,
  ): Promise<Result<CrmReportSavedViewDTO>> {
    const access = await authorize(actorId, workspaceId, 'VIEW')
    if (!access.ok) return access
    if (!findCrmReport(reportKey)) return err(crmReportNotFound())

    const filters = pickFilterParams(dto.filters)
    const parsed = parseReportFilters(filters)
    if (!parsed.ok) return parsed

    const saved = await CrmReportEntryRepository.upsertSavedView(
      workspaceId,
      actorId,
      reportKey,
      filters,
    )
    if (!saved.ok) return saved
    return ok(toCrmReportSavedViewDTO(saved.value))
  },

  async clearSavedView(
    actorId: string,
    workspaceId: string,
    reportKey: string,
  ): Promise<Result<void>> {
    const access = await authorize(actorId, workspaceId, 'VIEW')
    if (!access.ok) return access
    if (!findCrmReport(reportKey)) return err(crmReportNotFound())
    return CrmReportEntryRepository.deleteSavedView(
      workspaceId,
      actorId,
      reportKey,
    )
  },
}
