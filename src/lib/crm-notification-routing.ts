import {
  CRM_NOTIFICATION_DAILY_CAP_DEFAULT,
  CRM_PROPOSAL_PENDING_DAYS_DEFAULT,
  type CrmNotificationChannels,
  type CrmNotificationDefinition,
  type CrmNotificationKindId,
  type CrmRecipientRule,
  isCrmNotificationKindId,
} from './crm-notification-catalog'

/**
 * Pure routing of a CRM notification: who receives it, over which channels,
 * under which manager limits. No I/O, so every rule is unit-testable.
 */

/** Manager limits with every default applied. */
export interface ResolvedCrmNotificationLimits {
  enabled: boolean
  disabledKinds: CrmNotificationKindId[]
  mandatoryKinds: CrmNotificationKindId[]
  dailyCap: number
  quietStart: string | null
  quietEnd: string | null
  notifyManagersOnStageAuto: boolean
  proposalPendingDays: number
}

export const DEFAULT_CRM_NOTIFICATION_LIMITS: ResolvedCrmNotificationLimits = {
  enabled: true,
  disabledKinds: [],
  mandatoryKinds: [],
  dailyCap: CRM_NOTIFICATION_DAILY_CAP_DEFAULT,
  quietStart: null,
  quietEnd: null,
  notifyManagersOnStageAuto: false,
  proposalPendingDays: CRM_PROPOSAL_PENDING_DAYS_DEFAULT,
}

interface LimitsRow {
  crmNotificationsEnabled: boolean
  disabledNotificationKinds: string[]
  mandatoryNotificationKinds: string[]
  crmNotificationDailyCapPerUser: number
  crmNotificationQuietStart: string | null
  crmNotificationQuietEnd: string | null
  notifyManagersOnStageAuto: boolean
  proposalPendingDays: number
}

/** Saved row (or none, = defaults) to the limits the service applies. */
export function resolveCrmNotificationLimits(
  row: LimitsRow | null | undefined,
): ResolvedCrmNotificationLimits {
  if (!row) return DEFAULT_CRM_NOTIFICATION_LIMITS
  const known = (values: string[] | null | undefined) =>
    (values ?? []).filter(isCrmNotificationKindId)
  return {
    enabled: row.crmNotificationsEnabled,
    disabledKinds: known(row.disabledNotificationKinds),
    mandatoryKinds: known(row.mandatoryNotificationKinds),
    dailyCap: row.crmNotificationDailyCapPerUser,
    quietStart: row.crmNotificationQuietStart,
    quietEnd: row.crmNotificationQuietEnd,
    notifyManagersOnStageAuto: row.notifyManagersOnStageAuto,
    proposalPendingDays: row.proposalPendingDays,
  }
}

/**
 * Rules in force for a kind: the catalog default, plus the managers of an
 * automatic stage change when the workspace opted in.
 */
export function effectiveRecipientRules(
  kind: CrmNotificationKindId,
  rules: readonly CrmRecipientRule[],
  limits: ResolvedCrmNotificationLimits,
): CrmRecipientRule[] {
  const result = [...rules]
  if (
    kind === 'STAGE_AUTO_CHANGED' &&
    limits.notifyManagersOnStageAuto &&
    !result.includes('MANAGERS')
  ) {
    result.push('MANAGERS')
  }
  return result
}

interface RecipientSource {
  actorId?: string | null
  recipientIds?: string[]
  ownerId?: string | null
  assigneeId?: string | null
  approverId?: string | null
}

/**
 * Candidate user ids of a notification, in rule order: duplicates, empty
 * values and the actor (never told about their own action) are dropped.
 */
export function collectRecipientIds(
  rules: readonly CrmRecipientRule[],
  payload: RecipientSource,
  managerIds: readonly string[],
): string[] {
  const ids: (string | null | undefined)[] = []
  for (const rule of rules) {
    if (rule === 'OWNER') ids.push(payload.ownerId)
    else if (rule === 'ASSIGNEE') ids.push(payload.assigneeId)
    else if (rule === 'APPROVER') ids.push(payload.approverId)
    else if (rule === 'MANAGERS') ids.push(...managerIds)
    else if (rule === 'EXPLICIT') ids.push(...(payload.recipientIds ?? []))
  }
  return Array.from(
    new Set(ids.filter((id): id is string => !!id && id !== payload.actorId)),
  )
}

export function needsManagers(rules: readonly CrmRecipientRule[]): boolean {
  return rules.includes('MANAGERS')
}

/**
 * Channels a user ends up with: the saved choice, else the catalog default.
 * A mandatory kind cannot be muted in-app.
 */
export function resolveChannels(
  def: Pick<CrmNotificationDefinition, 'defaultChannels'>,
  saved: { inApp: boolean; email: boolean | null } | null | undefined,
  mandatory: boolean,
): CrmNotificationChannels {
  return {
    inApp: mandatory ? true : (saved?.inApp ?? def.defaultChannels.inApp),
    email: saved?.email ?? def.defaultChannels.email,
  }
}
