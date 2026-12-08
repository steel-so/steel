import { describe, expect, it } from 'vitest'
import {
  CRM_SETTINGS_DEFAULTS,
  UpdateCrmSettingsSchema,
} from '../crm-settings.schema'

describe('CRM_SETTINGS_DEFAULTS', () => {
  it('should reopen to the first stage with 15-day proposals by default', () => {
    expect(CRM_SETTINGS_DEFAULTS).toEqual({
      leadReopenStage: 'RECEIVED',
      proposalValidityDays: 15,
      notifyProposalExpiry: true,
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
    })
  })
})

describe('UpdateCrmSettingsSchema', () => {
  it('should accept a partial update', () => {
    expect(
      UpdateCrmSettingsSchema.safeParse({ proposalValidityDays: 30 }).success,
    ).toBe(true)
  })

  it('should accept only ALL or OWN as the member visibility of reports', () => {
    for (const value of ['ALL', 'OWN']) {
      expect(
        UpdateCrmSettingsSchema.safeParse({ reportsMemberVisibility: value })
          .success,
      ).toBe(true)
    }
    expect(
      UpdateCrmSettingsSchema.safeParse({ reportsMemberVisibility: 'TEAM' })
        .success,
    ).toBe(false)
  })

  it('should reject an empty payload', () => {
    expect(UpdateCrmSettingsSchema.safeParse({}).success).toBe(false)
  })

  it('should only accept open stages as the reopen target', () => {
    expect(
      UpdateCrmSettingsSchema.safeParse({ leadReopenStage: 'QUALIFIED' })
        .success,
    ).toBe(true)
    expect(
      UpdateCrmSettingsSchema.safeParse({ leadReopenStage: 'WON' }).success,
    ).toBe(false)
  })

  it('should bound the validity between 1 and 365 whole days', () => {
    for (const days of [0, 366, 1.5]) {
      expect(
        UpdateCrmSettingsSchema.safeParse({ proposalValidityDays: days })
          .success,
      ).toBe(false)
    }
    expect(
      UpdateCrmSettingsSchema.safeParse({ proposalValidityDays: 365 }).success,
    ).toBe(true)
  })

  it('should accept goal alert settings', () => {
    expect(
      UpdateCrmSettingsSchema.safeParse({
        goalNotificationsEnabled: false,
        goalNotifyManagers: true,
        goalAlertThresholds: [100, 25, 70],
      }).success,
    ).toBe(true)
  })

  it('should reject goal thresholds out of range, fractional or empty', () => {
    for (const goalAlertThresholds of [[], [0], [101], [10.5]]) {
      expect(
        UpdateCrmSettingsSchema.safeParse({ goalAlertThresholds }).success,
      ).toBe(false)
    }
  })
})

describe('UpdateCrmSettingsSchema owner routing', () => {
  it('should accept an ordered strategy list and a pool', () => {
    const parsed = UpdateCrmSettingsSchema.safeParse({
      opportunityOwnerStrategy: ['PORTFOLIO', 'PRODUCT', 'ROUND_ROBIN'],
      opportunityOwnerPool: ['u1', 'u2'],
    })
    expect(parsed.success).toBe(true)
  })

  it('should accept an empty list (manual only)', () => {
    expect(
      UpdateCrmSettingsSchema.safeParse({ opportunityOwnerStrategy: [] })
        .success,
    ).toBe(true)
  })

  it('should reject duplicated strategies, unknown ones and repeated users', () => {
    expect(
      UpdateCrmSettingsSchema.safeParse({
        opportunityOwnerStrategy: ['PORTFOLIO', 'PORTFOLIO'],
      }).success,
    ).toBe(false)
    expect(
      UpdateCrmSettingsSchema.safeParse({
        opportunityOwnerStrategy: ['RANDOM'],
      }).success,
    ).toBe(false)
    expect(
      UpdateCrmSettingsSchema.safeParse({ opportunityOwnerPool: ['u1', 'u1'] })
        .success,
    ).toBe(false)
  })
})

describe('UpdateCrmSettingsSchema funnel fields', () => {
  it('should accept every funnel field', () => {
    expect(
      UpdateCrmSettingsSchema.safeParse({
        funnelAutomationEnabled: false,
        funnelAutomationMaxStage: 'AWAITING_APPROVAL',
        funnelAutomationDisabledEvents: ['SALE_LOST', 'DEMO_DONE'],
        funnelAutomationMaxPerLeadPerDay: 10,
        funnelNotifyOwner: false,
      }).success,
    ).toBe(true)
  })

  it('should reject unknown stages and events', () => {
    expect(
      UpdateCrmSettingsSchema.safeParse({ funnelAutomationMaxStage: 'CLOSED' })
        .success,
    ).toBe(false)
    expect(
      UpdateCrmSettingsSchema.safeParse({
        funnelAutomationDisabledEvents: ['NOPE'],
      }).success,
    ).toBe(false)
  })

  it('should bound the daily cap between 1 and 100 whole moves', () => {
    for (const cap of [0, 101, 2.5]) {
      expect(
        UpdateCrmSettingsSchema.safeParse({
          funnelAutomationMaxPerLeadPerDay: cap,
        }).success,
      ).toBe(false)
    }
    for (const cap of [1, 100]) {
      expect(
        UpdateCrmSettingsSchema.safeParse({
          funnelAutomationMaxPerLeadPerDay: cap,
        }).success,
      ).toBe(true)
    }
  })
})
