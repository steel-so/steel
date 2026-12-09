import { logger } from '@/lib/axiom/logger'
import { ok, type Result } from '@/src/lib/result'
import type { WaLegacyTvSource } from '@/src/lib/whatsapp/dashboard-tv-rows'
import { toWhatsAppBroadcastListDTO } from '@/src/mappers/whatsapp-broadcast.mapper'
import { toWhatsAppConversationDTO } from '@/src/mappers/whatsapp-conversation.mapper'
import {
  toWaAttendanceRows,
  toWaConversationEventRows,
  toWaSlaCycleRows,
  toWaTeamMemberRows,
} from '@/src/mappers/whatsapp-dashboard-attendance.mapper'
import {
  toWaAiCampaignActionRows,
  toWaBroadcastRecipientRows,
  toWaCostRows,
  toWaMessageRows,
  toWaTemplateRows,
} from '@/src/mappers/whatsapp-dashboard-messaging.mapper'
import { toWaAiCampaignRecipientRows } from '@/src/mappers/whatsapp-dashboard-source.mapper'
import { WhatsAppBroadcastRepository } from '@/src/repositories/whatsapp-broadcast.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'
import { WhatsAppDashboardAttendanceRepository } from '@/src/repositories/whatsapp-dashboard-attendance.repository'
import { WhatsAppDashboardMessagingRepository } from '@/src/repositories/whatsapp-dashboard-messaging.repository'
import { WhatsAppDashboardSourceRepository } from '@/src/repositories/whatsapp-dashboard-source.repository'
import {
  WA_DASHBOARD_HISTORY_DAYS,
  WA_DASHBOARD_ROW_LIMITS,
  type WaDashboardSource,
} from '@/src/schemas/whatsapp-dashboard.schema'
import type { WaDashboardRow } from '@/types/whatsapp-dashboard'
import { assertModuleMember } from './authz'
import { WA_CHANNEL_LOADERS } from './whatsapp-dashboard-channels.loaders'

const DAY_MS = 86_400_000

type Loader = (
  workspaceId: string,
  since: Date,
  limit: number,
) => Promise<Result<WaDashboardRow[]>>

/** One loader per source: a new source only adds its entry here. */
const LOADERS: Record<WaDashboardSource, Loader> = {
  'whatsapp-ai-campaign-recipients': async (workspaceId, since, limit) => {
    const data =
      await WhatsAppDashboardSourceRepository.aiCampaignRecipientData(
        workspaceId,
        since,
        limit,
      )
    if (!data.ok) return data
    return ok(toWaAiCampaignRecipientRows(data.value))
  },
  'whatsapp-attendances': async (workspaceId, since, limit) => {
    const data = await WhatsAppDashboardAttendanceRepository.attendances(
      workspaceId,
      since,
      limit,
    )
    if (!data.ok) return data
    return ok(toWaAttendanceRows(data.value, new Date()))
  },
  'whatsapp-conversation-events': async (workspaceId, since, limit) => {
    const data = await WhatsAppDashboardAttendanceRepository.conversationEvents(
      workspaceId,
      since,
      limit,
    )
    if (!data.ok) return data
    return ok(toWaConversationEventRows(data.value))
  },
  'whatsapp-sla-cycles': async (workspaceId, since, limit) => {
    const data = await WhatsAppDashboardAttendanceRepository.slaCycleData(
      workspaceId,
      since,
      limit,
    )
    if (!data.ok) return data
    // The running targets (on time, at risk, breached) are read as of now.
    return ok(toWaSlaCycleRows(data.value, new Date()))
  },
  // Current state: the history window does not apply.
  'whatsapp-team-members': async (workspaceId, _since, limit) => {
    const data = await WhatsAppDashboardAttendanceRepository.teamMemberData(
      workspaceId,
      limit,
    )
    if (!data.ok) return data
    return ok(toWaTeamMemberRows(data.value))
  },
  'whatsapp-messages': async (workspaceId, since, limit) => {
    const messages = await WhatsAppDashboardMessagingRepository.messages(
      workspaceId,
      since,
      limit,
    )
    if (!messages.ok) return messages
    return ok(toWaMessageRows(messages.value))
  },
  'whatsapp-broadcast-recipients': async (workspaceId, since, limit) => {
    const data =
      await WhatsAppDashboardMessagingRepository.broadcastRecipientData(
        workspaceId,
        since,
        limit,
      )
    if (!data.ok) return data
    return ok(toWaBroadcastRecipientRows(data.value))
  },
  // Current state of the templates: the history window does not apply.
  'whatsapp-templates': async (workspaceId, _since, limit) => {
    const templates = await WhatsAppDashboardMessagingRepository.templates(
      workspaceId,
      limit,
    )
    if (!templates.ok) return templates
    return ok(toWaTemplateRows(templates.value))
  },
  'whatsapp-costs': async (workspaceId, since, limit) => {
    const data = await WhatsAppDashboardMessagingRepository.costData(
      workspaceId,
      since,
      limit,
    )
    if (!data.ok) return data
    return ok(toWaCostRows(data.value))
  },
  'whatsapp-ai-campaign-actions': async (workspaceId, since, limit) => {
    const runs =
      await WhatsAppDashboardMessagingRepository.aiCampaignActionRuns(
        workspaceId,
        since,
        limit,
      )
    if (!runs.ok) return runs
    return ok(toWaAiCampaignActionRows(runs.value))
  },
  ...WA_CHANNEL_LOADERS,
}

/**
 * Data of the widgets of the Comunicação dashboards. The logged-in path
 * (`rows`) has the same gate as the dashboards themselves (module enabled +
 * `dashboards:VIEW`); `rowsForWorkspace` skips it for callers that already
 * authorised the workspace (the TV link). The cut is the history of
 * `WA_DASHBOARD_HISTORY_DAYS` days with a row ceiling per source.
 */
export const WhatsAppDashboardSourceService = {
  async rows(
    actorId: string,
    workspaceId: string,
    source: WaDashboardSource,
    now: Date = new Date(),
  ): Promise<Result<WaDashboardRow[]>> {
    const access = await assertModuleMember(
      actorId,
      workspaceId,
      'COMMUNICATION',
      { resource: 'dashboards', action: 'VIEW' },
    )
    if (!access.ok) return access

    return WhatsAppDashboardSourceService.rowsForWorkspace(
      workspaceId,
      source,
      now,
    )
  },

  /**
   * Rows of a source for a workspace the caller already authorised: no
   * session or permission check here. Only the TV link may call it, after
   * resolving its token, and it must strip what a public screen cannot show.
   */
  async rowsForWorkspace(
    workspaceId: string,
    source: WaDashboardSource,
    now: Date = new Date(),
  ): Promise<Result<WaDashboardRow[]>> {
    const limit = WA_DASHBOARD_ROW_LIMITS[source]
    const since = new Date(now.getTime() - WA_DASHBOARD_HISTORY_DAYS * DAY_MS)
    const rows = await LOADERS[source](workspaceId, since, limit)
    if (!rows.ok) return rows
    if (rows.value.length >= limit) {
      logger.warn('whatsapp.dashboard.source_truncated', {
        workspaceId,
        source,
        limit,
      })
    }
    return rows
  },

  /**
   * Rows of the conversations and broadcast lists (the sources of the
   * default dashboards) for a workspace the caller already authorised.
   * Same contract as `rowsForWorkspace`: only the TV link calls it, and it
   * must strip what a public screen cannot show.
   */
  async legacyRowsForWorkspace(
    workspaceId: string,
    source: WaLegacyTvSource,
  ): Promise<Result<Record<string, unknown>[]>> {
    if (source === 'whatsapp-conversations') {
      const conversations =
        await WhatsAppConversationRepository.listByWorkspace(workspaceId)
      if (!conversations.ok) return conversations
      return ok(
        conversations.value.map(toWhatsAppConversationDTO) as unknown as Record<
          string,
          unknown
        >[],
      )
    }
    const broadcasts =
      await WhatsAppBroadcastRepository.listByWorkspace(workspaceId)
    if (!broadcasts.ok) return broadcasts
    return ok(
      broadcasts.value.map(toWhatsAppBroadcastListDTO) as unknown as Record<
        string,
        unknown
      >[],
    )
  },
}
