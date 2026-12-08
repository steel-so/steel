import { describe, expect, it } from 'vitest'
import {
  UpdateCrmNotificationLimitsSchema,
  UpdateCrmNotificationPreferencesSchema,
} from '../crm-notification.schema'

describe('UpdateCrmNotificationPreferencesSchema', () => {
  it('should accept a catalog kind with a channel', () => {
    const parsed = UpdateCrmNotificationPreferencesSchema.safeParse({
      preferences: [{ kind: 'LEAD_REPLIED', inApp: false, email: true }],
    })
    expect(parsed.success).toBe(true)
  })

  it('should reject unknown kinds, empty items and empty lists', () => {
    expect(
      UpdateCrmNotificationPreferencesSchema.safeParse({
        preferences: [{ kind: 'CRM_LEAD_ASSIGNED', inApp: false }],
      }).success,
    ).toBe(false)
    expect(
      UpdateCrmNotificationPreferencesSchema.safeParse({
        preferences: [{ kind: 'SALE_WON' }],
      }).success,
    ).toBe(false)
    expect(
      UpdateCrmNotificationPreferencesSchema.safeParse({ preferences: [] })
        .success,
    ).toBe(false)
  })
})

describe('UpdateCrmNotificationLimitsSchema', () => {
  it('should accept a partial update', () => {
    expect(
      UpdateCrmNotificationLimitsSchema.safeParse({
        crmNotificationDailyCapPerUser: 20,
      }).success,
    ).toBe(true)
    expect(
      UpdateCrmNotificationLimitsSchema.safeParse({
        mandatoryNotificationKinds: ['SALE_WON'],
        disabledNotificationKinds: ['GOAL_REACHED'],
      }).success,
    ).toBe(true)
  })

  it('should reject an empty body', () => {
    expect(UpdateCrmNotificationLimitsSchema.safeParse({}).success).toBe(false)
  })

  it('should bound the daily cap and the pending days', () => {
    for (const crmNotificationDailyCapPerUser of [0, -1, 1001, 2.5]) {
      expect(
        UpdateCrmNotificationLimitsSchema.safeParse({
          crmNotificationDailyCapPerUser,
        }).success,
      ).toBe(false)
    }
    expect(
      UpdateCrmNotificationLimitsSchema.safeParse({ proposalPendingDays: 0 })
        .success,
    ).toBe(false)
    expect(
      UpdateCrmNotificationLimitsSchema.safeParse({ proposalPendingDays: 61 })
        .success,
    ).toBe(false)
  })

  it('should take the quiet hours as a valid pair', () => {
    expect(
      UpdateCrmNotificationLimitsSchema.safeParse({
        crmNotificationQuietStart: '22:00',
        crmNotificationQuietEnd: '07:00',
      }).success,
    ).toBe(true)
    expect(
      UpdateCrmNotificationLimitsSchema.safeParse({
        crmNotificationQuietStart: '22:00',
      }).success,
    ).toBe(false)
    expect(
      UpdateCrmNotificationLimitsSchema.safeParse({
        crmNotificationQuietStart: '25:00',
        crmNotificationQuietEnd: '07:00',
      }).success,
    ).toBe(false)
    expect(
      UpdateCrmNotificationLimitsSchema.safeParse({
        crmNotificationQuietStart: null,
        crmNotificationQuietEnd: null,
      }).success,
    ).toBe(true)
    expect(
      UpdateCrmNotificationLimitsSchema.safeParse({
        crmNotificationQuietStart: null,
        crmNotificationQuietEnd: '07:00',
      }).success,
    ).toBe(false)
  })

  it('should reject a kind that is both disabled and mandatory', () => {
    expect(
      UpdateCrmNotificationLimitsSchema.safeParse({
        disabledNotificationKinds: ['SALE_WON'],
        mandatoryNotificationKinds: ['SALE_WON'],
      }).success,
    ).toBe(false)
  })
})
