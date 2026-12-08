import type { Prisma } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import { notFound, validationError } from '@/src/errors'
import type {
  CampaignAudienceRow,
  CampaignCandidate,
} from '@/src/lib/crm-campaign/audience'
import { slugifyCampaignName } from '@/src/lib/crm-campaign/campaign-url'
import {
  type CustomerContractVariables,
  customerContractVariables,
  resolveCustomerCandidates,
} from '@/src/lib/crm-campaign/customer-audience'
import {
  CUSTOMER_CAMPAIGN_PRESETS,
  findCustomerCampaignPreset,
  presetEmailHtml,
} from '@/src/lib/crm-campaign/customer-presets'
import { summarizeRecovery } from '@/src/lib/crm-campaign/customer-recovery'
import { err, ok, type Result } from '@/src/lib/result'
import { CrmCampaignRepository } from '@/src/repositories/crm-campaign.repository'
import { CrmCustomerCampaignRepository } from '@/src/repositories/crm-customer-campaign.repository'
import { CrmEmailTemplateRepository } from '@/src/repositories/crm-email-template.repository'
import type {
  CreateCrmCampaignFromPresetDTO,
  CrmCampaignCustomerFilters,
} from '@/src/schemas/crm-customer-campaign.schema'
import type {
  CrmCampaignRecoveryDTO,
  CrmCustomerCampaignCreatedDTO,
  CrmCustomerCampaignPresetDTO,
} from '@/types/crm-customer-campaign'
import { assertModuleEnabled, assertModuleMember } from './authz'

/**
 * Campaigns for customers: the customers source of the audience, the
 * win-back presets, the customer variables of the messages and the recovery
 * metrics. Campaign permissions are the `email` resource; reading customers
 * also needs `companies` and `people` (the same the Clientes tab asks).
 */

const campaignAccess = (
  actorId: string,
  workspaceId: string,
  action: 'VIEW' | 'CREATE',
) =>
  assertModuleMember(actorId, workspaceId, 'CRM', {
    resource: 'email',
    action,
  })

async function uniqueSlug(
  workspaceId: string,
  name: string,
): Promise<Result<string>> {
  const base = slugifyCampaignName(name)
  const taken = await CrmCampaignRepository.listSlugsLike(workspaceId, base)
  if (!taken.ok) return taken
  const used = new Set(taken.value)
  if (!used.has(base)) return ok(base)
  let n = 2
  while (used.has(`${base}-${n}`)) n += 1
  return ok(`${base}-${n}`)
}

export const CrmCustomerCampaignService = {
  /** The viewer may read the customers' people and companies. */
  async assertAudienceAccess(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<true>> {
    for (const resource of ['companies', 'people'] as const) {
      const allowed = await assertModuleMember(actorId, workspaceId, 'CRM', {
        resource,
        action: 'VIEW',
      })
      if (!allowed.ok) return allowed
    }
    return ok(true as const)
  },

  /** Candidates of the customers source; none when the source is off. */
  async resolveCandidates(
    workspaceId: string,
    filters: CrmCampaignCustomerFilters | undefined,
    now: Date = new Date(),
  ): Promise<Result<CampaignCandidate[]>> {
    if (!filters) return ok([])
    const records = await CrmCustomerCampaignRepository.listAudienceRecords(
      workspaceId,
      filters,
    )
    if (!records.ok) return records
    return ok(resolveCustomerCandidates(records.value, filters, now))
  },

  async validateFilters(
    workspaceId: string,
    filters: CrmCampaignCustomerFilters | undefined,
  ): Promise<Result<void>> {
    if (!filters || filters.productIds.length === 0) return ok(undefined)
    const exist = await CrmCustomerCampaignRepository.productsExist(
      workspaceId,
      filters.productIds,
    )
    if (!exist.ok) return exist
    if (!exist.value) return err(validationError('Produto não encontrado'))
    return ok(undefined)
  },

  /**
   * Records the customers of a launch snapshot (the baseline of the recovery
   * metrics). Best effort: a failure here never undoes the launch.
   */
  async recordLaunch(
    workspaceId: string,
    campaignId: string,
    rows: CampaignAudienceRow[],
    now: Date,
  ): Promise<void> {
    const customerIds = [
      ...new Set(
        rows.flatMap((row) => (row.customerId ? [row.customerId] : [])),
      ),
    ]
    if (customerIds.length === 0) return
    const statuses = await CrmCustomerCampaignRepository.statusByIds(
      workspaceId,
      customerIds,
    )
    if (!statuses.ok) {
      logger.error('crm.campaign.customer_enrollment_failed', {
        component: 'CrmCustomerCampaignService',
        campaignId,
        reason: statuses.error.code,
      })
      return
    }
    const created = await CrmCustomerCampaignRepository.createEnrollments(
      workspaceId,
      campaignId,
      'AUDIENCE',
      customerIds.flatMap((customerId) => {
        const customerStatus = statuses.value.get(customerId)
        return customerStatus ? [{ customerId, customerStatus }] : []
      }),
      now,
    )
    if (!created.ok) {
      logger.error('crm.campaign.customer_enrollment_failed', {
        component: 'CrmCustomerCampaignService',
        campaignId,
        reason: created.error.code,
      })
    }
  },

  /** `{{produto_contratado}}` and `{{vencimento_contrato}}` of one customer. */
  async contractVariables(
    workspaceId: string,
    customerId: string,
    now: Date = new Date(),
  ): Promise<Result<CustomerContractVariables>> {
    const contracts = await CrmCustomerCampaignRepository.listContracts(
      workspaceId,
      customerId,
    )
    if (!contracts.ok) return contracts
    return ok(customerContractVariables(contracts.value, now))
  },

  async recovery(
    actorId: string,
    workspaceId: string,
    campaignId: string,
  ): Promise<Result<CrmCampaignRecoveryDTO>> {
    const allowed = await campaignAccess(actorId, workspaceId, 'VIEW')
    if (!allowed.ok) return allowed
    const campaign = await CrmCampaignRepository.findById(
      campaignId,
      workspaceId,
    )
    if (!campaign.ok) return campaign

    const enrollments =
      await CrmCustomerCampaignRepository.listEnrollments(campaignId)
    if (!enrollments.ok) return enrollments
    const customers = await CrmCustomerCampaignRepository.recoveryCustomers(
      workspaceId,
      enrollments.value.map((row) => row.customerId),
    )
    if (!customers.ok) return customers

    const since = enrollments.value.reduce<Date | null>(
      (min, row) => (!min || row.enrolledAt < min ? row.enrolledAt : min),
      null,
    )
    const deals = since
      ? await CrmCustomerCampaignRepository.wonDealsSince(workspaceId, since, {
          companyIds: customers.value.flatMap((c) =>
            c.companyId ? [c.companyId] : [],
          ),
          leadIds: customers.value.flatMap((c) =>
            c.sourceLeadId ? [c.sourceLeadId] : [],
          ),
        })
      : ok([])
    if (!deals.ok) return deals

    const summary = summarizeRecovery(
      enrollments.value,
      customers.value,
      deals.value,
    )
    return ok({
      ...summary,
      customers: summary.customers.map((customer) => ({
        customerId: customer.customerId,
        name: customer.name,
        reasons: customer.reasons,
        recoveredAt: customer.recoveredAt.toISOString(),
      })),
    })
  },

  async listPresets(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<CrmCustomerCampaignPresetDTO[]>> {
    const allowed = await campaignAccess(actorId, workspaceId, 'VIEW')
    if (!allowed.ok) return allowed
    return ok(
      CUSTOMER_CAMPAIGN_PRESETS.map((preset) => ({
        id: preset.id,
        name: preset.name,
        description: preset.description,
        filters: preset.filters,
        emailSubject: preset.emailSubject,
        whatsappDelayHours: preset.whatsappDelayHours,
        maxAttemptsPerLead: preset.maxAttemptsPerLead,
      })),
    )
  },

  /**
   * A DRAFT campaign from a preset: customers audience, relationship
   * purpose, e-mail then WhatsApp, stop on reply, attempt cap and the
   * suggested texts (a free-HTML e-mail template is created for the body).
   * Nothing is sent: the manager reviews the draft and launches it.
   */
  async createFromPreset(
    actorId: string,
    workspaceId: string,
    dto: CreateCrmCampaignFromPresetDTO,
  ): Promise<Result<CrmCustomerCampaignCreatedDTO>> {
    const allowed = await campaignAccess(actorId, workspaceId, 'CREATE')
    if (!allowed.ok) return allowed
    const audienceAccess =
      await CrmCustomerCampaignService.assertAudienceAccess(
        actorId,
        workspaceId,
      )
    if (!audienceAccess.ok) return audienceAccess

    const preset = findCustomerCampaignPreset(dto.presetId)
    if (!preset) return err(notFound('Preset'))
    const name = dto.name ?? preset.name

    const slug = await uniqueSlug(workspaceId, name)
    if (!slug.ok) return slug
    const defaults = await CrmCampaignRepository.findLatestDefaults(workspaceId)
    if (!defaults.ok) return defaults
    const legalBasis = defaults.value?.emailLegalBasis ?? null

    const connection =
      await CrmCustomerCampaignRepository.findZapiConnectionId(workspaceId)
    if (!connection.ok) return connection
    const communication = await assertModuleEnabled(
      workspaceId,
      'COMMUNICATION',
    )
    const whatsappConnectionId =
      communication.ok && connection.value ? connection.value : null

    const template = await CrmEmailTemplateRepository.create({
      workspaceId,
      createdById: actorId,
      name: `${name} (e-mail)`,
      subject: preset.emailSubject,
      contentHtml: presetEmailHtml(preset),
      kind: 'LEGACY',
    })
    if (!template.ok) return template

    const created = await CrmCampaignRepository.create({
      workspaceId,
      createdById: actorId,
      name,
      slug: slug.value,
      emailFrom: defaults.value?.emailFrom ?? null,
      emailLegalBasis: legalBasis,
      whatsappLegalBasis: defaults.value?.whatsappLegalBasis ?? legalBasis,
    })
    if (!created.ok) return created

    const data: Prisma.CrmCampaignUncheckedUpdateInput = {
      purpose: 'RELATIONSHIP',
      firstChannel: 'EMAIL',
      stopOnReply: true,
      maxAttemptsPerLead: preset.maxAttemptsPerLead,
      whatsappDelayHours: preset.whatsappDelayHours,
      emailEnabled: true,
      emailTemplateId: template.value.id,
      emailSubject: preset.emailSubject,
      audience: {
        mailingListIds: [],
        allPeople: false,
        leadStages: [],
        customers: preset.filters,
      },
      whatsappText: preset.whatsappText,
      whatsappEnabled: whatsappConnectionId !== null,
      whatsappConnectionId,
      updatedById: actorId,
    }
    const updated = await CrmCampaignRepository.update(created.value.id, data)
    if (!updated.ok) return updated

    auditMutation({
      entity: 'crm_campaign',
      action: 'create',
      actorId,
      targetId: created.value.id,
      meta: { workspaceId, preset: preset.id },
    })
    return ok({
      id: updated.value.id,
      name: updated.value.name,
      slug: updated.value.slug,
      whatsappEnabled: updated.value.whatsappEnabled,
    })
  },
}
