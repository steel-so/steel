import { auditMutation } from '@/lib/axiom/audit'
import { ok, type Result } from '@/src/lib/result'
import { toCrmSettingsDTO } from '@/src/mappers/crm-settings.mapper'
import { CrmSettingsRepository } from '@/src/repositories/crm-settings.repository'
import { normalizeThresholds } from '@/src/schemas/crm-goal.schema'
import type { UpdateCrmSettingsDTO } from '@/src/schemas/crm-settings.schema'
import type { CrmSettingsDTO } from '@/types/crm-settings'
import { assertModuleMember, assertModulePrivileged } from './authz'
import { recordCrmActivity } from './crm-activity-recorder'
import { validateWinbackSettings } from './crm-customer-winback-settings'

/** Valores efetivos usados pelas regras de negócio (salvos ou padrão). */
export type ResolvedCrmSettings = Pick<
  CrmSettingsDTO,
  | 'leadReopenStage'
  | 'proposalValidityDays'
  | 'notifyProposalExpiry'
  | 'customerInactiveAfterDays'
  | 'funnelAutomationEnabled'
  | 'funnelAutomationMaxStage'
  | 'funnelAutomationDisabledEvents'
  | 'funnelAutomationMaxPerLeadPerDay'
  | 'funnelNotifyOwner'
  | 'goalNotificationsEnabled'
  | 'goalAlertThresholds'
  | 'goalNotifyManagers'
  | 'customerWinbackEnabled'
  | 'customerWinbackCampaignId'
  | 'renewalLeadDays'
  | 'renewalAutoCreateOpportunity'
  | 'workflowRunRetentionDays'
  | 'reportsMemberVisibility'
>

export const CrmSettingsService = {
  /** Qualquer membro do CRM lê (a UI mostra, p.ex., para onde o lead volta). */
  async get(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<CrmSettingsDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM')
    if (!membership.ok) return membership

    const result = await CrmSettingsRepository.findByWorkspace(workspaceId)
    if (!result.ok) return result

    return ok(toCrmSettingsDTO(workspaceId, result.value))
  },

  /** Só OWNER/ADMIN alteram as configurações do CRM. */
  async update(
    actorId: string,
    workspaceId: string,
    dto: UpdateCrmSettingsDTO,
  ): Promise<Result<CrmSettingsDTO>> {
    const membership = await assertModulePrivileged(actorId, workspaceId, 'CRM')
    if (!membership.ok) return membership

    const winback = await validateWinbackSettings(workspaceId, dto)
    if (!winback.ok) return winback

    const result = await CrmSettingsRepository.upsert(workspaceId, {
      ...dto,
      ...(dto.goalAlertThresholds && {
        goalAlertThresholds: normalizeThresholds(dto.goalAlertThresholds),
      }),
      updatedById: actorId,
    })

    if (!result.ok) {
      auditMutation({
        entity: 'crm_settings',
        action: 'update',
        actorId,
        outcome: 'failure',
        reason: result.error.code,
      })
      return result
    }

    auditMutation({
      entity: 'crm_settings',
      action: 'update',
      actorId,
      targetId: workspaceId,
      meta: { ...dto },
    })
    void recordCrmActivity({
      workspaceId,
      actorUserId: actorId,
      entity: 'settings',
      event: 'updated',
      record: { id: workspaceId },
      fields: Object.keys(dto),
    })

    return ok(toCrmSettingsDTO(workspaceId, result.value))
  },

  /**
   * Configurações efetivas de uma workspace, sem checagem de acesso — para
   * uso interno de outros services e do worker (quem chama já autorizou).
   */
  async resolve(workspaceId: string): Promise<Result<ResolvedCrmSettings>> {
    const result = await CrmSettingsRepository.findByWorkspace(workspaceId)
    if (!result.ok) return result

    const dto = toCrmSettingsDTO(workspaceId, result.value)
    return ok({
      leadReopenStage: dto.leadReopenStage,
      proposalValidityDays: dto.proposalValidityDays,
      notifyProposalExpiry: dto.notifyProposalExpiry,
      customerInactiveAfterDays: dto.customerInactiveAfterDays,
      funnelAutomationEnabled: dto.funnelAutomationEnabled,
      funnelAutomationMaxStage: dto.funnelAutomationMaxStage,
      funnelAutomationDisabledEvents: dto.funnelAutomationDisabledEvents,
      funnelAutomationMaxPerLeadPerDay: dto.funnelAutomationMaxPerLeadPerDay,
      funnelNotifyOwner: dto.funnelNotifyOwner,
      goalNotificationsEnabled: dto.goalNotificationsEnabled,
      goalAlertThresholds: dto.goalAlertThresholds,
      goalNotifyManagers: dto.goalNotifyManagers,
      customerWinbackEnabled: dto.customerWinbackEnabled,
      customerWinbackCampaignId: dto.customerWinbackCampaignId,
      renewalLeadDays: dto.renewalLeadDays,
      renewalAutoCreateOpportunity: dto.renewalAutoCreateOpportunity,
      workflowRunRetentionDays: dto.workflowRunRetentionDays,
      reportsMemberVisibility: dto.reportsMemberVisibility,
    })
  },
}
