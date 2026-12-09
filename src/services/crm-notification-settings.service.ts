import { auditMutation } from '@/lib/axiom/audit'
import { validationError } from '@/src/errors'
import {
  crmNotificationDefinitions,
  isCrmNotificationKindId,
} from '@/src/lib/crm-notification-catalog'
import {
  resolveChannels,
  resolveCrmNotificationLimits,
} from '@/src/lib/crm-notification-routing'
import { err, ok, type Result } from '@/src/lib/result'
import {
  CrmNotificationLimitsRepository,
  type CrmNotificationLimitsRow,
} from '@/src/repositories/crm-notification-limits.repository'
import { CrmNotificationPreferenceRepository } from '@/src/repositories/crm-notification-preference.repository'
import type {
  UpdateCrmNotificationLimitsDTO,
  UpdateCrmNotificationPreferencesDTO,
} from '@/src/schemas/crm-notification.schema'
import type {
  CrmNotificationLimitsDTO,
  CrmNotificationPreferenceDTO,
} from '@/types/crm-notification'
import { assertModuleMember, assertModulePrivileged } from './authz'
import { recordCrmActivity } from './crm-activity-recorder'

function toLimitsDTO(
  workspaceId: string,
  row: CrmNotificationLimitsRow | null,
): CrmNotificationLimitsDTO {
  const limits = resolveCrmNotificationLimits(row)
  return {
    workspaceId,
    crmNotificationsEnabled: limits.enabled,
    disabledNotificationKinds: limits.disabledKinds,
    mandatoryNotificationKinds: limits.mandatoryKinds,
    crmNotificationDailyCapPerUser: limits.dailyCap,
    crmNotificationQuietStart: limits.quietStart,
    crmNotificationQuietEnd: limits.quietEnd,
    notifyManagersOnStageAuto: limits.notifyManagersOnStageAuto,
    proposalPendingDays: limits.proposalPendingDays,
    isDefault: row === null,
    updatedAt: row ? row.updatedAt.toISOString() : null,
  }
}

/**
 * Manager limits of the CRM notifications (columns of `CrmSettings`): any CRM
 * member reads them, only OWNER/ADMIN change them.
 */
export const CrmNotificationLimitsService = {
  async get(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<CrmNotificationLimitsDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM')
    if (!membership.ok) return membership

    const row = await CrmNotificationLimitsRepository.find(workspaceId)
    if (!row.ok) return row
    return ok(toLimitsDTO(workspaceId, row.value))
  },

  async update(
    actorId: string,
    workspaceId: string,
    dto: UpdateCrmNotificationLimitsDTO,
  ): Promise<Result<CrmNotificationLimitsDTO>> {
    const membership = await assertModulePrivileged(actorId, workspaceId, 'CRM')
    if (!membership.ok) return membership

    const current = await CrmNotificationLimitsRepository.find(workspaceId)
    if (!current.ok) return current
    const before = resolveCrmNotificationLimits(current.value)

    // The pair of lists must stay disjoint after the merge, not only inside
    // the request: marking mandatory a kind that is already off is a conflict.
    const disabled = dto.disabledNotificationKinds ?? before.disabledKinds
    const mandatory = dto.mandatoryNotificationKinds ?? before.mandatoryKinds
    const conflict = disabled.filter((kind) => mandatory.includes(kind))
    if (conflict.length > 0) {
      return err(
        validationError(
          'Um tipo não pode ser desativado e obrigatório ao mesmo tempo',
          { kinds: conflict },
        ),
      )
    }

    const saved = await CrmNotificationLimitsRepository.upsert(
      workspaceId,
      {
        ...dto,
        ...(dto.disabledNotificationKinds
          ? {
              disabledNotificationKinds: Array.from(
                new Set(dto.disabledNotificationKinds),
              ),
            }
          : {}),
        ...(dto.mandatoryNotificationKinds
          ? {
              mandatoryNotificationKinds: Array.from(
                new Set(dto.mandatoryNotificationKinds),
              ),
            }
          : {}),
      },
      actorId,
    )
    if (!saved.ok) {
      auditMutation({
        entity: 'crm_notification_limits',
        action: 'update',
        actorId,
        outcome: 'failure',
        reason: saved.error.code,
        meta: { workspaceId },
      })
      return saved
    }

    auditMutation({
      entity: 'crm_notification_limits',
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
    return ok(toLimitsDTO(workspaceId, saved.value))
  },
}

/** Per-user channel choices over the catalog kinds. */
export const CrmNotificationPreferenceService = {
  async list(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<CrmNotificationPreferenceDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM')
    if (!membership.ok) return membership

    const [rows, limitsRow] = await Promise.all([
      CrmNotificationPreferenceRepository.listByUser(workspaceId, actorId),
      CrmNotificationLimitsRepository.find(workspaceId),
    ])
    if (!rows.ok) return rows
    if (!limitsRow.ok) return limitsRow

    const limits = resolveCrmNotificationLimits(limitsRow.value)
    const saved = new Map(rows.value.map((row) => [row.kind, row]))

    return ok(
      crmNotificationDefinitions().map((def) => {
        const mandatory = limits.mandatoryKinds.includes(def.id)
        const channels = resolveChannels(def, saved.get(def.id), mandatory)
        return {
          kind: def.id,
          label: def.label,
          description: def.description,
          severity: def.severity,
          urgent: def.urgent,
          inApp: channels.inApp,
          email: channels.email,
          mandatory,
          disabledByManager: limits.disabledKinds.includes(def.id),
        }
      }),
    )
  },

  /**
   * Saves the user's choices. Muting a kind the manager marked mandatory is
   * refused (422) and nothing in the request is saved.
   */
  async update(
    actorId: string,
    workspaceId: string,
    dto: UpdateCrmNotificationPreferencesDTO,
  ): Promise<Result<CrmNotificationPreferenceDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM')
    if (!membership.ok) return membership

    const limitsRow = await CrmNotificationLimitsRepository.find(workspaceId)
    if (!limitsRow.ok) return limitsRow
    const limits = resolveCrmNotificationLimits(limitsRow.value)

    const blocked = dto.preferences.filter(
      (item) =>
        item.inApp === false && limits.mandatoryKinds.includes(item.kind),
    )
    if (blocked.length > 0) {
      return err(
        validationError(
          'Este aviso é obrigatório no workspace e não pode ser silenciado',
          { kinds: Array.from(new Set(blocked.map((item) => item.kind))) },
        ),
      )
    }

    // Last write wins per field when the same kind is sent twice.
    const byKind = new Map<string, { inApp?: boolean; email?: boolean }>()
    for (const item of dto.preferences) {
      byKind.set(item.kind, {
        ...byKind.get(item.kind),
        ...(item.inApp === undefined ? {} : { inApp: item.inApp }),
        ...(item.email === undefined ? {} : { email: item.email }),
      })
    }
    const items = Array.from(byKind, ([kind, value]) => ({ kind, ...value }))

    const saved = await CrmNotificationPreferenceRepository.upsertMany(
      workspaceId,
      actorId,
      items.filter((item) => isCrmNotificationKindId(item.kind)),
    )
    if (!saved.ok) {
      auditMutation({
        entity: 'crm_notification_preference',
        action: 'update',
        actorId,
        outcome: 'failure',
        reason: saved.error.code,
        meta: { workspaceId },
      })
      return saved
    }

    auditMutation({
      entity: 'crm_notification_preference',
      action: 'update',
      actorId,
      meta: {
        workspaceId,
        muted: items.filter((i) => i.inApp === false).map((i) => i.kind),
        unmuted: items.filter((i) => i.inApp === true).map((i) => i.kind),
        emailOn: items.filter((i) => i.email === true).map((i) => i.kind),
        emailOff: items.filter((i) => i.email === false).map((i) => i.kind),
      },
    })

    return CrmNotificationPreferenceService.list(actorId, workspaceId)
  },
}
