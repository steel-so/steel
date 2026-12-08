import type { CrmSettings } from '@prisma/client'
import {
  CRM_SETTINGS_DEFAULTS,
  type CrmLeadOpenStage,
} from '@/src/schemas/crm-settings.schema'
import type { CrmSettingsDTO } from '@/types/crm-settings'

/** Linha salva (ou ausência dela, = valores padrão) → DTO. */
export function toCrmSettingsDTO(
  workspaceId: string,
  settings: CrmSettings | null,
): CrmSettingsDTO {
  if (!settings) {
    return {
      workspaceId,
      ...CRM_SETTINGS_DEFAULTS,
      opportunityOwnerStrategy: [],
      opportunityOwnerPool: [],
      funnelAutomationDisabledEvents: [
        ...CRM_SETTINGS_DEFAULTS.funnelAutomationDisabledEvents,
      ],
      isDefault: true,
      updatedById: null,
      updatedAt: null,
    }
  }
  return {
    workspaceId: settings.workspaceId,
    // O schema só aceita etapas abertas; WON/LOST nunca chegam a ser gravados.
    leadReopenStage: settings.leadReopenStage as CrmLeadOpenStage,
    proposalValidityDays: settings.proposalValidityDays,
    notifyProposalExpiry: settings.notifyProposalExpiry,
    opportunityOwnerStrategy: settings.opportunityOwnerStrategy,
    opportunityOwnerPool: settings.opportunityOwnerPool,
    customerInactiveAfterDays: settings.customerInactiveAfterDays,
    funnelAutomationEnabled: settings.funnelAutomationEnabled,
    funnelAutomationMaxStage: settings.funnelAutomationMaxStage,
    funnelAutomationDisabledEvents: settings.funnelAutomationDisabledEvents,
    funnelAutomationMaxPerLeadPerDay: settings.funnelAutomationMaxPerLeadPerDay,
    funnelNotifyOwner: settings.funnelNotifyOwner,
    goalNotificationsEnabled: settings.goalNotificationsEnabled,
    goalAlertThresholds: settings.goalAlertThresholds,
    goalNotifyManagers: settings.goalNotifyManagers,
    customerWinbackEnabled: settings.customerWinbackEnabled,
    customerWinbackCampaignId: settings.customerWinbackCampaignId,
    renewalLeadDays: settings.renewalLeadDays,
    renewalAutoCreateOpportunity: settings.renewalAutoCreateOpportunity,
    workflowRunRetentionDays: settings.workflowRunRetentionDays,
    reportsMemberVisibility: settings.reportsMemberVisibility,
    isDefault: false,
    updatedById: settings.updatedById,
    updatedAt: settings.updatedAt.toISOString(),
  }
}
