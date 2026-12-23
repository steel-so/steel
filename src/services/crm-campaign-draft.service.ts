import { auditMutation } from '@/lib/axiom/audit'
import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import { validationError } from '@/src/errors'
import { parseCampaignScheduledAt } from '@/src/lib/crm-campaign/schedule'
import { err, ok, type Result } from '@/src/lib/result'
import type {
  SaveCrmCampaignDraftInput,
  UpdateCrmCampaignDTO,
} from '@/src/schemas/crm-campaign.schema'
import type { CrmCampaignDraftSavedDTO } from '@/types/crm-campaign'
import { CrmCampaignService } from './crm-campaign.service'
import { CrmMailingListService } from './crm-mailing-list.service'

/** Lists named in the refusal for an unknown list id (a reasonable cap). */
const LIST_HINT_LIMIT = 20

/**
 * Checks the audience list ids against the workspace's own lists. An id the
 * model made up is refused with the real lists (name and id only, no contact
 * data) so it can pick one instead of guessing again.
 */
async function assertKnownLists(
  actorId: string,
  workspaceId: string,
  ids: string[] | undefined,
): Promise<Result<true>> {
  if (!ids || ids.length === 0) return ok(true)
  const lists = await CrmMailingListService.list(actorId, workspaceId, {
    archived: 'include',
  })
  if (!lists.ok) return lists
  const known = new Set(lists.value.map((list) => list.id))
  const unknown = [...new Set(ids)].filter((id) => !known.has(id))
  if (unknown.length === 0) return ok(true)
  const available = lists.value
    .filter((list) => !list.archivedAt)
    .slice(0, LIST_HINT_LIMIT)
    .map((list) => ({ id: list.id, name: list.name }))
  const hint =
    available.length > 0
      ? ` Listas disponíveis: ${available.map((l) => `“${l.name}” (id ${l.id})`).join('; ')}.`
      : ' Não há listas neste workspace; importe contatos do Apollo para criar uma.'
  return err(
    validationError(
      `Lista de e-mail não encontrada: o id informado não existe neste workspace. Nunca invente ids: use um id da lista abaixo (a importação do Apollo devolve o mailingListId da lista criada).${hint}`,
      { availableLists: available },
    ),
  )
}

/**
 * Campaign draft saved from the conversation (ADR 0078, PR 3b). The draft is
 * the CRM campaign itself, in DRAFT (ADR 0065): the same fields the dispatch
 * (PR 3c) reads (audience lists, channel, template/text, link, cadence,
 * sender and legal basis inherited from the latest campaign). Saving never
 * sends, schedules or launches: `launch` is a separate step with its own
 * confirmation, and it is where the number/template quality gate runs
 * (ADR 0070, `assertCampaignSendAllowed`). Authorization and workspace
 * isolation are those of `CrmCampaignService` (CRM > email).
 */

function toUpdate(
  input: SaveCrmCampaignDraftInput,
  scheduledAt: Date | null | undefined,
): UpdateCrmCampaignDTO {
  const dto: UpdateCrmCampaignDTO = {}
  if (input.name !== undefined) dto.name = input.name
  const channels = input.channels ?? (input.channel ? [input.channel] : null)
  if (channels) {
    dto.whatsappEnabled = channels.includes('WHATSAPP')
    dto.emailEnabled = channels.includes('EMAIL')
    // With both channels, the first one listed is sent first.
    dto.firstChannel = channels[0]
  }
  if (input.mailingListIds) {
    dto.audience = {
      mailingListIds: input.mailingListIds,
      allPeople: false,
      leadStages: [],
    }
  }
  if (input.whatsappConnectionId !== undefined) {
    dto.whatsappConnectionId = input.whatsappConnectionId
  }
  if (input.whatsappTemplateId !== undefined) {
    dto.whatsappTemplateId = input.whatsappTemplateId
  }
  if (input.whatsappText !== undefined) dto.whatsappText = input.whatsappText
  if (input.emailSubject !== undefined) dto.emailSubject = input.emailSubject
  if (input.emailPreheader !== undefined) {
    dto.emailPreheader = input.emailPreheader
  }
  if (input.emailTemplateId !== undefined) {
    dto.emailTemplateId = input.emailTemplateId
  }
  // The link is optional (ADR 0065): only set when the draft names one.
  if (input.formId !== undefined) {
    dto.destinationType = 'FORM'
    dto.formId = input.formId
  }
  if (input.externalUrl !== undefined) {
    dto.destinationType = 'EXTERNAL_URL'
    dto.externalUrl = input.externalUrl
  }
  if (input.utmMedium !== undefined) dto.utmMedium = input.utmMedium
  if (input.sendIntervalSeconds !== undefined) {
    dto.sendIntervalSeconds = input.sendIntervalSeconds
  }
  if (input.sendWindowStartHour !== undefined) {
    dto.sendWindowStartHour = input.sendWindowStartHour
  }
  if (input.sendWindowEndHour !== undefined) {
    dto.sendWindowEndHour = input.sendWindowEndHour
  }
  if (input.sendWeekdaysOnly !== undefined) {
    dto.sendWeekdaysOnly = input.sendWeekdaysOnly
  }
  if (input.maxAttemptsPerLead !== undefined) {
    dto.maxAttemptsPerLead = input.maxAttemptsPerLead
  }
  if (input.stopOnReply !== undefined) dto.stopOnReply = input.stopOnReply
  if (scheduledAt !== undefined) dto.scheduledAt = scheduledAt
  return dto
}

export const CrmCampaignDraftService = {
  /** Creates (name + channel) or edits (campaignId) a DRAFT campaign. */
  async save(
    actorId: string,
    workspaceId: string,
    input: SaveCrmCampaignDraftInput,
  ): Promise<Result<CrmCampaignDraftSavedDTO>> {
    const known = await assertKnownLists(
      actorId,
      workspaceId,
      input.mailingListIds,
    )
    if (!known.ok) return known
    // Checked again here: the time may have passed between preview and click.
    let scheduledAt: Date | null | undefined
    if (typeof input.scheduledAt === 'string') {
      const when = parseCampaignScheduledAt(input.scheduledAt)
      if (!when.ok) return when
      scheduledAt = when.value
    } else if (input.scheduledAt === null) {
      scheduledAt = null
    }
    let campaignId = input.campaignId
    let created = false
    if (!campaignId) {
      const draft = await CrmCampaignService.create(actorId, workspaceId, {
        name: input.name as string,
      })
      if (!draft.ok) return draft
      campaignId = draft.value.id
      created = true
    }

    const saved = await CrmCampaignService.update(
      actorId,
      workspaceId,
      campaignId,
      toUpdate(input, scheduledAt),
    )
    if (!saved.ok) {
      // Do not leave an empty draft behind when its first save is refused.
      if (created) {
        await CrmCampaignService.remove(actorId, workspaceId, campaignId)
      }
      return saved
    }

    const campaign = saved.value
    const channels = [
      ...(campaign.emailEnabled ? (['EMAIL'] as const) : []),
      ...(campaign.whatsappEnabled ? (['WHATSAPP'] as const) : []),
    ]
    if (channels.length === 2 && campaign.firstChannel === 'WHATSAPP') {
      channels.reverse()
    }
    const channel = channels[0] ?? 'EMAIL'
    auditMutation({
      entity: 'crm_campaign',
      action: created ? 'create' : 'update',
      actorId,
      targetId: campaign.id,
      meta: {
        workspaceId,
        channel,
        channels,
        lists: campaign.audience.mailingListIds.length,
        issues: campaign.issues.length,
        scheduled: Boolean(scheduledAt),
      },
    })
    logger.info(
      'crm.campaign.draft_saved',
      logFields(
        { component: 'CrmCampaignDraftService', workspaceId, actorId },
        {
          campaignId: campaign.id,
          created,
          channel,
          channels,
          issues: campaign.issues.length,
        },
      ),
    )
    return ok({
      id: campaign.id,
      name: campaign.name,
      status: campaign.status,
      created,
      channel,
      channels,
      mailingListIds: campaign.audience.mailingListIds,
      issues: campaign.issues,
    })
  },
}

