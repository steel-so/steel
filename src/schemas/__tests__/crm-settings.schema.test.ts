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
    })
  })
})

describe('UpdateCrmSettingsSchema', () => {
  it('should accept a partial update', () => {
    expect(
      UpdateCrmSettingsSchema.safeParse({ proposalValidityDays: 30 }).success,
    ).toBe(true)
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
      UpdateCrmSettingsSchema.safeParse({ leadReopenStage: 'CLOSED' }).success,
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

  it('should accept goal alert settings and normalise the thresholds', () => {
    const parsed = UpdateCrmSettingsSchema.safeParse({
      goalNotificationsEnabled: false,
      goalNotifyManagers: true,
      goalAlertThresholds: [100, 25, 25, 70],
    })
    expect(parsed.success).toBe(true)
    expect(parsed.data?.goalAlertThresholds).toEqual([25, 70, 100])
  })

  it('should reject goal thresholds out of range, fractional or empty', () => {
    for (const goalAlertThresholds of [[], [0], [101], [10.5]]) {
      expect(
        UpdateCrmSettingsSchema.safeParse({ goalAlertThresholds }).success,
      ).toBe(false)
    }
  })
})
