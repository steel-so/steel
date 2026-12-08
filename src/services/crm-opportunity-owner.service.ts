import { logger } from '@/lib/axiom/logger'
import {
  OPPORTUNITY_ROTATION_SCOPE,
  pickPortfolioOwner,
  pickProductOwner,
  type ResolvedOwner,
  resolveOwnerByOrder,
} from '@/src/lib/crm-opportunity-owner'
import { ok, type Result } from '@/src/lib/result'
import { CrmOpportunityOwnerRepository } from '@/src/repositories/crm-opportunity-owner.repository'
import { CrmSettingsRepository } from '@/src/repositories/crm-settings.repository'
import { notifyCrmOpportunityAssigned } from './crm-notifications'

export interface ResolveOwnerInput {
  workspaceId: string
  companyId?: string | null
  pointOfContactId?: string | null
  productIds?: string[]
}

export const CrmOpportunityOwnerService = {
  /**
   * Owner for a new opportunity according to the workspace's ordered rules
   * (portfolio, product, round robin); `null` when no rule yields an active
   * member. No access check: callers have already authorised the creation.
   */
  async resolveOwner(
    input: ResolveOwnerInput,
  ): Promise<Result<ResolvedOwner | null>> {
    const settings = await CrmSettingsRepository.findByWorkspace(
      input.workspaceId,
    )
    if (!settings.ok) return settings
    const order = settings.value?.opportunityOwnerStrategy ?? []
    if (order.length === 0) return ok(null)

    const activeOnly = async (userIds: string[]): Promise<string[]> => {
      const active = await CrmOpportunityOwnerRepository.filterActiveMembers(
        input.workspaceId,
        userIds,
      )
      return active.ok ? active.value : []
    }

    const owner = await resolveOwnerByOrder(order, {
      PORTFOLIO: async () => {
        const owners = await CrmOpportunityOwnerRepository.findAccountOwners(
          input.workspaceId,
          input,
        )
        if (!owners.ok) return null
        const candidate = pickPortfolioOwner(owners.value)
        return candidate ? ((await activeOnly([candidate]))[0] ?? null) : null
      },
      PRODUCT: async () => {
        const productIds = input.productIds ?? []
        if (productIds.length === 0) return null
        const owners = await CrmOpportunityOwnerRepository.findProductOwners(
          input.workspaceId,
          productIds,
        )
        if (!owners.ok) return null
        const candidate = pickProductOwner(productIds, owners.value)
        return candidate ? ((await activeOnly([candidate]))[0] ?? null) : null
      },
      ROUND_ROBIN: async () => {
        const pool = settings.value?.opportunityOwnerPool ?? []
        const eligible = await activeOnly(pool)
        const picked = await CrmOpportunityOwnerRepository.pickNext(
          input.workspaceId,
          OPPORTUNITY_ROTATION_SCOPE,
          eligible,
        )
        return picked.ok ? picked.value : null
      },
    })

    if (owner) {
      logger.info('crm.opportunity.owner_routed', {
        workspaceId: input.workspaceId,
        strategy: owner.strategy,
      })
    }
    return ok(owner)
  },

  /**
   * Routing for a creation without an explicit owner. Never fails the
   * creation: any problem just leaves the opportunity without an owner.
   */
  async routeForCreate(
    input: ResolveOwnerInput & { ownerId?: string | null },
  ): Promise<ResolvedOwner | null> {
    if (input.ownerId) return null
    const result = await CrmOpportunityOwnerService.resolveOwner(input)
    return result.ok ? result.value : null
  },

  /** Tells the routed owner about the opportunity that landed on them. */
  notifyRouted(input: {
    workspaceId: string
    opportunity: { id: string; name: string }
    routed: ResolvedOwner
    actorId: string
  }): void {
    void notifyCrmOpportunityAssigned({
      workspaceId: input.workspaceId,
      opportunity: input.opportunity,
      ownerId: input.routed.ownerId,
      actorId: input.actorId,
      routedBy: input.routed.strategy,
    })
  },
}
