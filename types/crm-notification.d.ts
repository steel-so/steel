import type {
  CrmNotificationKindId,
  CrmNotificationSeverity,
} from '@/src/lib/crm-notification-catalog'

/** One catalog kind as the current user sees it on the settings screen. */
export interface CrmNotificationPreferenceDTO {
  kind: CrmNotificationKindId
  label: string
  description: string
  severity: CrmNotificationSeverity
  /** Urgent kinds ignore the quiet hours. */
  urgent: boolean
  /** Effective in-app choice (always `true` for a mandatory kind). */
  inApp: boolean
  /** Effective e-mail choice (the saved one, else the catalog default). */
  email: boolean
  /** The manager made the kind mandatory: it cannot be muted. */
  mandatory: boolean
  /** The manager turned the kind off for the whole workspace. */
  disabledByManager: boolean
}

/** Manager limits of the CRM notifications (columns of `CrmSettings`). */
export interface CrmNotificationLimitsDTO {
  workspaceId: string
  crmNotificationsEnabled: boolean
  disabledNotificationKinds: CrmNotificationKindId[]
  mandatoryNotificationKinds: CrmNotificationKindId[]
  crmNotificationDailyCapPerUser: number
  /** `HH:mm` in America/Sao_Paulo; both `null` = quiet hours off. */
  crmNotificationQuietStart: string | null
  crmNotificationQuietEnd: string | null
  notifyManagersOnStageAuto: boolean
  proposalPendingDays: number
  /** `true` while the workspace never saved CRM settings. */
  isDefault: boolean
  updatedAt: string | null
}
