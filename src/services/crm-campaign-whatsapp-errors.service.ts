import { auditMutation } from '@/lib/axiom/audit'
import { CrmCampaignDispatchCache } from '@/src/cache/crm-campaign-dispatch.cache'
import { crmCampaignLocked } from '@/src/errors'
import {
  whatsappErrorCode,
  whatsappErrorInfo,
} from '@/src/lib/crm-campaign/whatsapp-error-code'
import { err, ok, type Result } from '@/src/lib/result'
import {
  CrmCampaignRecipientRepository,
  CrmCampaignRepository,
} from '@/src/repositories/crm-campaign.repository'
import {
  CRM_CAMPAIGN_ERRORS_EXPORT_MAX,
  CRM_CAMPAIGN_RESEND_MAX,
  type ResendCrmCampaignFailedDTO,
} from '@/src/schemas/crm-campaign.schema'
import type {
  CrmCampaignResendResultDTO,
  CrmCampaignWhatsAppErrorsDTO,
} from '@/types/crm-campaign'
import { assertModuleMember } from './authz'
import {
  assertCampaignWhatsAppQuality,
  CrmCampaignSendService,
} from './crm-campaign-send.service'

/** Resendable only while the campaign can still send or was closed. */
const RESEND_STATUSES = ['SENDING', 'PAUSED', 'COMPLETED', 'FAILED'] as const
const EXPORT_MAX = CRM_CAMPAIGN_ERRORS_EXPORT_MAX

function authorize(
  actorId: string,
  workspaceId: string,
  action: 'VIEW' | 'EDIT',
) {
  return assertModuleMember(actorId, workspaceId, 'CRM', {
    resource: 'email',
    action,
  })
}

/** A spreadsheet runs a cell starting with = + - @ as a formula. */
function csvCell(value: string | number | null): string {
  let text = value === null ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

const percent = (part: number, whole: number) =>
  whole > 0 ? Math.min(100, Math.round((part / whole) * 1000) / 10) : 0

export const CrmCampaignWhatsAppErrorsService = {
  /** Failed WhatsApp messages by Meta error code, with the pace in use. */
  async summary(
    actorId: string,
    workspaceId: string,
    campaignId: string,
  ): Promise<Result<CrmCampaignWhatsAppErrorsDTO>> {
    const membership = await authorize(actorId, workspaceId, 'VIEW')
    if (!membership.ok) return membership
    const campaign = await CrmCampaignRepository.findById(
      campaignId,
      workspaceId,
    )
    if (!campaign.ok) return campaign

    const [groups, reached] = await Promise.all([
      CrmCampaignRecipientRepository.whatsappErrorBreakdown(campaignId),
      CrmCampaignRecipientRepository.countWhatsAppReached(campaignId),
    ])
    if (!groups.ok) return groups
    if (!reached.ok) return reached

    const failedCount = groups.value.reduce((sum, g) => sum + g.count, 0)
    const base = Math.max(reached.value, failedCount)
    return ok({
      sentCount: reached.value,
      failedCount,
      failedPercent: percent(failedCount, base),
      sendIntervalSeconds: campaign.value.sendIntervalSeconds,
      byCode: groups.value.map((group) => {
        const info = whatsappErrorInfo(group.code)
        return {
          code: group.code,
          count: group.count,
          percent: percent(group.count, base),
          title: info.title,
          resendRisky: info.resendRisky,
        }
      }),
    })
  },

  /**
   * Manual resend: failed rows go back to PENDING and the normal dispatch
   * sends them at the campaign pace (same queue, same interval). Never
   * automatic; a round already waiting in the queue picks them up at its
   * end instead of starting a second pace.
   */
  async resend(
    actorId: string,
    workspaceId: string,
    campaignId: string,
    dto: ResendCrmCampaignFailedDTO,
    now: Date = new Date(),
  ): Promise<Result<CrmCampaignResendResultDTO>> {
    const membership = await authorize(actorId, workspaceId, 'EDIT')
    if (!membership.ok) return membership
    const found = await CrmCampaignRepository.findById(campaignId, workspaceId)
    if (!found.ok) return found
    const campaign = found.value

    if (
      !campaign.whatsappEnabled ||
      !(RESEND_STATUSES as readonly string[]).includes(campaign.status)
    ) {
      return err(
        crmCampaignLocked(
          'Esta campanha não aceita reenvio de WhatsApp na situação atual',
        ),
      )
    }
    const allowed = await assertCampaignWhatsAppQuality(campaign)
    if (!allowed.ok) return allowed

    const picked = await CrmCampaignRecipientRepository.listResendable(
      campaignId,
      {
        ids: dto.recipientIds,
        errorCode: dto.errorCode,
        search: dto.search,
      },
      CRM_CAMPAIGN_RESEND_MAX,
    )
    if (!picked.ok) return picked
    const { rows, total } = picked.value
    if (rows.length === 0) {
      return ok({
        requeued: 0,
        remaining: 0,
        sendIntervalSeconds: campaign.sendIntervalSeconds,
      })
    }

    const requeued = await CrmCampaignRecipientRepository.requeueFailedWhatsApp(
      campaignId,
      rows.map((row) => row.id),
    )
    if (!requeued.ok) return requeued

    let live = campaign
    if (requeued.value > 0 && campaign.status !== 'PAUSED') {
      // A closed campaign (all sent) opens again to send the resends.
      if (campaign.status !== 'SENDING') {
        const reopened = await CrmCampaignRepository.transition(
          campaignId,
          ['COMPLETED', 'FAILED'],
          { status: 'SENDING', completedAt: null, updatedById: actorId },
        )
        if (!reopened.ok) return reopened
        if (reopened.value) live = reopened.value
      }
      // A round of this channel still waiting in the queue ends by picking
      // the PENDING rows up (chain or tick): do not start a second pace.
      const waiting = await CrmCampaignDispatchCache.isHeld(
        campaignId,
        'WHATSAPP',
      )
      if (!waiting) {
        await CrmCampaignSendService.enqueueDispatch(
          { ...live, emailEnabled: false },
          now,
        )
      }
    }

    const previousCodes: Record<string, number> = {}
    for (const row of rows) {
      const code = whatsappErrorCode(row.whatsappError) ?? 'none'
      previousCodes[code] = (previousCodes[code] ?? 0) + 1
    }
    // One record per batch, never per contact.
    auditMutation({
      entity: 'crm_campaign',
      action: 'update',
      actorId,
      targetId: campaignId,
      meta: {
        workspaceId,
        operation: 'resend_failed_whatsapp',
        requeued: requeued.value,
        filter: {
          errorCode: dto.errorCode ?? null,
          search: Boolean(dto.search),
          selected: dto.recipientIds?.length ?? 0,
        },
        previousCodes,
      },
    })

    return ok({
      requeued: requeued.value,
      remaining: Math.max(0, total - rows.length),
      sendIntervalSeconds: campaign.sendIntervalSeconds,
    })
  },

  /** CSV of the failed contacts (phone included): for campaign editors/viewers only. */
  async exportCsv(
    actorId: string,
    workspaceId: string,
    campaignId: string,
    errorCode?: string,
  ): Promise<Result<{ csv: string; truncated: boolean }>> {
    const membership = await authorize(actorId, workspaceId, 'VIEW')
    if (!membership.ok) return membership
    const campaign = await CrmCampaignRepository.findById(
      campaignId,
      workspaceId,
    )
    if (!campaign.ok) return campaign

    const rows = await CrmCampaignRecipientRepository.listFailedForExport(
      campaignId,
      errorCode,
      EXPORT_MAX + 1,
    )
    if (!rows.ok) return rows
    const truncated = rows.value.length > EXPORT_MAX
    const exported = truncated ? rows.value.slice(0, EXPORT_MAX) : rows.value

    const lines = [
      'nome;email;telefone;codigo_erro;erro;reenvios',
      ...exported.map((row) =>
        [
          row.name,
          row.email,
          row.waId,
          whatsappErrorCode(row.whatsappError),
          row.whatsappError,
          row.whatsappResendCount,
        ]
          .map(csvCell)
          .join(';'),
      ),
    ]
    auditMutation({
      entity: 'crm_campaign',
      action: 'update',
      actorId,
      targetId: campaignId,
      meta: {
        workspaceId,
        operation: 'export_failed_whatsapp',
        rows: exported.length,
        truncated,
        errorCode: errorCode ?? null,
      },
    })
    return ok({ csv: `﻿${lines.join('\r\n')}\r\n`, truncated })
  },
}
