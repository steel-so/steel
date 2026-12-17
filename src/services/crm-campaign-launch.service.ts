import { auditMutation } from '@/lib/axiom/audit'
import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import {
  crmCampaignIncomplete,
  crmCampaignLocked,
  crmCampaignNoRecipients,
  validationError,
} from '@/src/errors'
import { err, ok, type Result } from '@/src/lib/result'
import { assertCampaignSendAllowed } from '@/src/lib/whatsapp/campaign-quality-gate'
import { metaNumberQualityOf } from '@/src/lib/whatsapp/meta-number-quality'
import { CrmCampaignLookupRepository } from '@/src/repositories/crm-campaign-lookup.repository'
import {
  type CrmCampaignAudience,
  LaunchCrmCampaignSchema,
} from '@/src/schemas/crm-campaign.schema'
import type {
  CrmCampaignLaunchedDTO,
  CrmCampaignLaunchPlanDTO,
  CrmCampaignTemplateQualityDTO,
} from '@/types/crm-campaign'
import { CrmCampaignService } from './crm-campaign.service'
import { WhatsAppUsageService } from './whatsapp-usage.service'

/**
 * Launch of a campaign draft proposed from the conversation (ADR 0078,
 * confirmation 2). It adds nothing to how a campaign is sent: the dispatch is
 * `CrmCampaignService.launch` (plan, opt-out/unsubscribe, window and pace,
 * click link, Resend webhook; ADR 0065). This service only
 *
 * - `plan`: validates every gate WITHOUT changing anything and builds the
 *   final summary the human confirms (counts only, no recipient data);
 * - `launch`: validates again at confirm time, then calls the existing
 *   launch. Idempotency is the caller's claim (`PENDING → EXECUTED`) plus
 *   the DRAFT-only transition inside the launch, so a second confirm never
 *   sends twice.
 *
 * Authorization and workspace isolation stay in `CrmCampaignService` (CRM >
 * email: VIEW to read, EDIT to launch).
 */

/** Opt-in guidance shown with the proposal: guidance, not proof (ADR 0078). */
export const CAMPAIGN_OPT_IN_NOTICE =
  'Orientação, não prova de consentimento: confirme que estes contatos aceitaram receber a comunicação. A responsabilidade pela base é do workspace. Quem já pediu descadastro (opt-out) fica de fora, e as mensagens levam o link de descadastro.'

export const CrmCampaignLaunchService = {
  /** Read-only: refuses when anything would stop the launch. */
  async plan(
    actorId: string,
    workspaceId: string,
    campaignId: string,
    now: Date = new Date(),
  ): Promise<Result<CrmCampaignLaunchPlanDTO>> {
    const found = await CrmCampaignService.get(actorId, workspaceId, campaignId)
    if (!found.ok) return found
    const campaign = found.value

    if (campaign.status !== 'DRAFT') return err(crmCampaignLocked())
    if (campaign.issues.length > 0) {
      return err(crmCampaignIncomplete(campaign.issues))
    }

    // Number/template quality (ADR 0070): RED refuses; only Meta templates
    // are rated.
    let numberQuality: CrmCampaignTemplateQualityDTO | null = null
    let templateQuality: CrmCampaignTemplateQualityDTO | null = null
    let whatsappTemplate: string | null = null
    if (
      campaign.whatsappEnabled &&
      campaign.whatsappConnectionId &&
      campaign.whatsappTemplateId
    ) {
      const connection = await CrmCampaignLookupRepository.findConnection(
        workspaceId,
        campaign.whatsappConnectionId,
      )
      if (!connection.ok) return connection
      if (connection.value?.provider === 'META') {
        const template = await CrmCampaignLookupRepository.findWhatsAppTemplate(
          workspaceId,
          connection.value.id,
          campaign.whatsappTemplateId,
        )
        if (!template.ok) return template
        if (template.value) {
          const allowed = await assertCampaignSendAllowed(
            connection.value,
            template.value,
            'CRM_CAMPAIGN',
          )
          if (!allowed.ok) return allowed
          whatsappTemplate = template.value.name
          templateQuality = template.value.quality
          numberQuality = await metaNumberQualityOf(connection.value)
        }
      }
    }

    // Audience as the launch will resolve it: opt-outs and the communication
    // blocklist are already out of `reachable`.
    const reach = await CrmCampaignService.audiencePreview(
      actorId,
      workspaceId,
      {
        audience: campaign.audience as CrmCampaignAudience,
        emailEnabled: campaign.emailEnabled,
        whatsappEnabled: campaign.whatsappEnabled,
      },
    )
    if (!reach.ok) return reach
    const email = campaign.emailEnabled ? reach.value.email : null
    const whatsapp = campaign.whatsappEnabled ? reach.value.whatsapp : null
    const messages = (email?.reachable ?? 0) + (whatsapp?.reachable ?? 0)
    if (messages === 0) return err(crmCampaignNoRecipients())

    // Plan limit: the monthly WhatsApp message budget. E-mail campaigns have
    // no plan limit of their own (the monthly cap is the newsletter's).
    let planRemaining: number | null = null
    if (whatsapp && whatsapp.reachable > 0) {
      const usage = await WhatsAppUsageService.get(actorId, workspaceId)
      if (!usage.ok) return usage
      const { used, limit } = usage.value.messages
      if (limit !== null) {
        planRemaining = Math.max(0, limit - used)
        if (whatsapp.reachable > planRemaining) {
          return err(
            validationError(
              `A campanha tem ${whatsapp.reachable} destinatário(s) no WhatsApp, mas o limite mensal de mensagens só comporta mais ${planRemaining}. Reduza o público ou peça a um administrador para ajustar o limite em Ajustes > Comunicação.`,
              { limit, used, recipients: whatsapp.reachable },
            ),
          )
        }
      }
    }

    const scheduled =
      campaign.scheduledAt && new Date(campaign.scheduledAt) > now
        ? campaign.scheduledAt
        : null
    return ok({
      campaignId: campaign.id,
      name: campaign.name,
      channels: [
        ...(campaign.whatsappEnabled ? (['WHATSAPP'] as const) : []),
        ...(campaign.emailEnabled ? (['EMAIL'] as const) : []),
      ],
      lists: campaign.audience.mailingListIds.length,
      messages,
      reach: { email, whatsapp },
      whatsappTemplate,
      emailSubject: campaign.emailEnabled ? campaign.emailSubject : null,
      emailFrom: campaign.emailEnabled ? campaign.emailFrom : null,
      sendWindowStartHour: campaign.sendWindowStartHour,
      sendWindowEndHour: campaign.sendWindowEndHour,
      sendWeekdaysOnly: campaign.sendWeekdaysOnly,
      sendIntervalSeconds: campaign.sendIntervalSeconds,
      scheduledAt: scheduled,
      planRemaining,
      numberQuality,
      templateQuality,
      emailLegalBasis: campaign.emailEnabled ? campaign.emailLegalBasis : null,
      whatsappLegalBasis: campaign.whatsappEnabled
        ? campaign.whatsappLegalBasis
        : null,
    })
  },

  /**
   * Runs on the human confirmation: every gate again (the state may have
   * changed since the proposal), then the existing launch. Like the manual
   * route, it needs the LGPD legal-basis declaration
   * (`LaunchCrmCampaignSchema`, `confirmLegalBasis: true`): without it
   * nothing launches. Only the human click on the card supplies it; the
   * model never does.
   */
  async launch(
    actorId: string,
    workspaceId: string,
    campaignId: string,
    declaration: unknown,
  ): Promise<Result<CrmCampaignLaunchedDTO>> {
    if (!LaunchCrmCampaignSchema.safeParse(declaration).success) {
      auditMutation({
        entity: 'crm_campaign',
        action: 'accept',
        actorId,
        targetId: campaignId,
        outcome: 'failure',
        reason: 'LEGAL_BASIS_NOT_DECLARED',
        meta: { workspaceId, via: 'ai_launch_confirmation' },
      })
      return err(validationError('Confirme a base legal para o envio'))
    }
    const plan = await CrmCampaignLaunchService.plan(
      actorId,
      workspaceId,
      campaignId,
    )
    if (!plan.ok) {
      auditMutation({
        entity: 'crm_campaign',
        action: 'accept',
        actorId,
        targetId: campaignId,
        outcome: 'failure',
        reason: plan.error.code,
        meta: { workspaceId, via: 'ai_launch_confirmation' },
      })
      return plan
    }

    const launched = await CrmCampaignService.launch(
      actorId,
      workspaceId,
      campaignId,
    )
    if (!launched.ok) {
      auditMutation({
        entity: 'crm_campaign',
        action: 'accept',
        actorId,
        targetId: campaignId,
        outcome: 'failure',
        reason: launched.error.code,
        meta: { workspaceId, via: 'ai_launch_confirmation' },
      })
      return launched
    }

    // Counts only: never names, e-mails or phones.
    auditMutation({
      entity: 'crm_campaign',
      action: 'accept',
      actorId,
      targetId: campaignId,
      meta: {
        workspaceId,
        via: 'ai_launch_confirmation',
        channels: plan.value.channels,
        messages: plan.value.messages,
        status: launched.value.status,
        legalBasisDeclared: {
          by: actorId,
          whatsappLegalBasis: plan.value.whatsappLegalBasis,
          emailLegalBasis: plan.value.emailLegalBasis,
        },
      },
    })
    logger.info(
      'crm.campaign.ai_launch_confirmed',
      logFields(
        { component: 'CrmCampaignLaunchService', workspaceId, actorId },
        {
          campaignId,
          channels: plan.value.channels,
          messages: plan.value.messages,
          status: launched.value.status,
        },
      ),
    )
    return ok({
      id: launched.value.id,
      name: launched.value.name,
      status: launched.value.status,
      messages: plan.value.messages,
    })
  },
}
