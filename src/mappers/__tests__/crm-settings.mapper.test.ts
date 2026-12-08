import { describe, expect, it } from 'vitest'
import { createFakeCrmSettings } from '@/src/__tests__/factories/crm-settings.factory'
import { toCrmSettingsDTO } from '../crm-settings.mapper'

describe('toCrmSettingsDTO()', () => {
  it('should expose the defaults when there is no saved row', () => {
    expect(toCrmSettingsDTO('ws1', null)).toEqual({
      workspaceId: 'ws1',
      leadReopenStage: 'RECEIVED',
      proposalValidityDays: 15,
      notifyProposalExpiry: true,
      opportunityOwnerStrategy: [],
      opportunityOwnerPool: [],
      customerInactiveAfterDays: 90,
      funnelAutomationEnabled: true,
      funnelAutomationMaxStage: 'NEGOTIATION',
      funnelAutomationDisabledEvents: [],
      funnelAutomationMaxPerLeadPerDay: 5,
      funnelNotifyOwner: true,
      goalNotificationsEnabled: true,
      goalAlertThresholds: [50, 80, 100],
      goalNotifyManagers: false,
      customerWinbackEnabled: false,
      customerWinbackCampaignId: null,
      renewalLeadDays: 60,
      renewalAutoCreateOpportunity: true,
      workflowRunRetentionDays: 90,
      reportsMemberVisibility: 'OWN',
      isDefault: true,
      updatedById: null,
      updatedAt: null,
    })
  })

  it('should map a saved row', () => {
    const updatedAt = new Date('2026-09-18T12:00:00.000Z')
    const dto = toCrmSettingsDTO(
      'ws1',
      createFakeCrmSettings({
        workspaceId: 'ws1',
        leadReopenStage: 'QUALIFIED',
        proposalValidityDays: 30,
        notifyProposalExpiry: false,
        opportunityOwnerStrategy: ['PORTFOLIO', 'ROUND_ROBIN'],
        opportunityOwnerPool: ['u1', 'u2'],
        customerInactiveAfterDays: 45,
        funnelAutomationEnabled: false,
        funnelAutomationMaxStage: 'WON',
        funnelAutomationDisabledEvents: ['SALE_LOST'],
        funnelAutomationMaxPerLeadPerDay: 2,
        funnelNotifyOwner: false,
        goalAlertThresholds: [25, 100],
        goalNotifyManagers: true,
        customerWinbackEnabled: true,
        customerWinbackCampaignId: 'cmp1',
        renewalLeadDays: 30,
        renewalAutoCreateOpportunity: false,
        reportsMemberVisibility: 'ALL',
        updatedById: 'u1',
        updatedAt,
      }),
    )
    expect(dto).toEqual({
      workspaceId: 'ws1',
      leadReopenStage: 'QUALIFIED',
      proposalValidityDays: 30,
      notifyProposalExpiry: false,
      opportunityOwnerStrategy: ['PORTFOLIO', 'ROUND_ROBIN'],
      opportunityOwnerPool: ['u1', 'u2'],
      customerInactiveAfterDays: 45,
      funnelAutomationEnabled: false,
      funnelAutomationMaxStage: 'WON',
      funnelAutomationDisabledEvents: ['SALE_LOST'],
      funnelAutomationMaxPerLeadPerDay: 2,
      funnelNotifyOwner: false,
      goalNotificationsEnabled: true,
      goalAlertThresholds: [25, 100],
      goalNotifyManagers: true,
      customerWinbackEnabled: true,
      customerWinbackCampaignId: 'cmp1',
      renewalLeadDays: 30,
      renewalAutoCreateOpportunity: false,
      workflowRunRetentionDays: 90,
      reportsMemberVisibility: 'ALL',
      isDefault: false,
      updatedById: 'u1',
      updatedAt: updatedAt.toISOString(),
    })
  })
})
