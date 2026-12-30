import { createId } from '@paralleldrive/cuid2'
import type { WhatsAppSettings } from '@prisma/client'

export function createFakeWhatsAppSettings(
  overrides?: Partial<WhatsAppSettings>,
): WhatsAppSettings {
  const now = new Date()
  return {
    id: createId(),
    workspaceId: createId(),
    autoCloseAfterHours: 24,
    sentimentAlertEnabled: true,
    sentimentAlertThreshold: -0.3,
    sentimentAlertNotifyInApp: true,
    sentimentAlertNotifyEmail: false,
    sentimentAlertRecipientIds: [],
    sentimentAlertAssignToId: null,
    sentimentAlertCooldownHours: 6,
    monthlyConversationLimit: null,
    monthlyMessageLimit: null,
    callRecordingEnabled: false,
    callRecordingNotice: null,
    callRecordingRetentionDays: 90,
    callTranscriptionEnabled: true,
    audioTranscriptionEnabled: true,
    closeStatusMinSelections: 0,
    closeStatusMaxSelections: 1,
    businessHoursEnabled: false,
    businessHoursStart: '08:00',
    businessHoursEnd: '18:00',
    businessHoursDays: [1, 2, 3, 4, 5],
    unassignedAlertNotifyInApp: true,
    unassignedAlertNotifyEmail: false,
    unassignedReminderMinutes: 10,
    distributionMode: 'OFF',
    distributionMaxOpenPerAgent: null,
    distributionOnlyAvailable: true,
    distributionRespectBusinessHours: true,
    distributionLastAssignedUserId: null,
    whatsappCheckTtlDays: 30,
    marketingLiteEnabled: false,
    marketingLiteCloudFallback: true,
    copilotSummaryOnTransfer: false,
    monthlyCostBudget: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}
