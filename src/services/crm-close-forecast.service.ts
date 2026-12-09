import { auditMutation } from '@/lib/axiom/audit'
import {
  CLOSE_DATE_POLICY_DEFAULTS,
  type CloseDatePolicy,
  effectiveProbability,
  shouldWarnMissingCloseDate,
  weightedAmount,
} from '@/src/lib/crm-close-forecast'
import { ok, type Result } from '@/src/lib/result'
import {
  type CloseDatePolicyRow,
  CrmCloseForecastRepository,
} from '@/src/repositories/crm-close-forecast.repository'
import type {
  CrmOpportunityCloseForecastDTO,
  UpdateCrmCloseDatePolicyDTO,
} from '@/src/schemas/crm-close-date-policy.schema'
import { assertModuleMember, assertModulePrivileged } from './authz'
import { recordCrmActivity } from './crm-activity-recorder'

export function toPolicy(row: CloseDatePolicyRow | null): CloseDatePolicy {
  if (!row) return CLOSE_DATE_POLICY_DEFAULTS
  return {
    warningEnabled: row.closeDateWarningEnabled,
    lateStageProbability: row.closeDateLateStageProbability,
  }
}

export const CrmCloseForecastService = {
  async getPolicy(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<CloseDatePolicy>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM')
    if (!membership.ok) return membership

    const row = await CrmCloseForecastRepository.findPolicy(workspaceId)
    if (!row.ok) return row
    return ok(toPolicy(row.value))
  },

  /** Only OWNER/ADMIN change it. The policy warns; it never blocks. */
  async updatePolicy(
    actorId: string,
    workspaceId: string,
    dto: UpdateCrmCloseDatePolicyDTO,
  ): Promise<Result<CloseDatePolicy>> {
    const membership = await assertModulePrivileged(actorId, workspaceId, 'CRM')
    if (!membership.ok) return membership

    const saved = await CrmCloseForecastRepository.upsertPolicy(workspaceId, {
      closeDateWarningEnabled: dto.warningEnabled,
      closeDateLateStageProbability: dto.lateStageProbability,
      updatedById: actorId,
    })
    if (!saved.ok) return saved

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
    return ok(toPolicy(saved.value))
  },

  /** Expected close date, probability and weighted value of one deal. */
  async getOpportunityForecast(
    actorId: string,
    workspaceId: string,
    opportunityId: string,
  ): Promise<Result<CrmOpportunityCloseForecastDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'opportunities',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const [opportunity, policyRow] = await Promise.all([
      CrmCloseForecastRepository.findOpportunity(opportunityId, workspaceId),
      CrmCloseForecastRepository.findPolicy(workspaceId),
    ])
    if (!opportunity.ok) return opportunity
    if (!policyRow.ok) return policyRow

    const policy = toPolicy(policyRow.value)
    const deal = opportunity.value
    const probability = effectiveProbability(
      deal.probability,
      deal.stage.probability,
    )

    return ok({
      opportunityId: deal.id,
      closeDate: deal.closeDate ? deal.closeDate.toISOString() : null,
      amount: deal.amount,
      probability,
      weightedAmount: weightedAmount(deal.amount, probability),
      stageName: deal.stage.name,
      missingCloseDateWarning: shouldWarnMissingCloseDate(
        {
          closeDate: deal.closeDate,
          probability,
          stageCategory: deal.stage.category,
        },
        policy,
      ),
      policy,
    })
  },
}
