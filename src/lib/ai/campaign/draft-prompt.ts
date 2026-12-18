import type { CrmCampaign } from '@prisma/client'
import { CrmCampaignRepository } from '@/src/repositories/crm-campaign.repository'

/** A draft untouched for longer than this is not "in progress" any more. */
const RECENT_DRAFT_MS = 60 * 60 * 1000

function audienceListIds(audience: unknown): string[] {
  const ids = (audience as { mailingListIds?: unknown } | null)?.mailingListIds
  return Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === 'string')
    : []
}

/**
 * System-prompt section with the campaign draft the guided chat flow is
 * filling (the state lives in the database, not in the model's memory), or
 * '' when there is none. Ids are given so the model can update the draft.
 */
export function campaignDraftSection(draft: CrmCampaign | null): string {
  if (!draft) return ''
  const channels = [
    draft.firstChannel === 'WHATSAPP' && draft.whatsappEnabled && 'WHATSAPP',
    draft.emailEnabled && 'EMAIL',
    draft.firstChannel !== 'WHATSAPP' && draft.whatsappEnabled && 'WHATSAPP',
  ].filter(Boolean)
  const lists = audienceListIds(draft.audience)
  const window =
    draft.sendWindowStartHour !== null
      ? `${draft.sendWindowStartHour}h-${draft.sendWindowEndHour ?? '?'}h`
      : null
  const filled: [string, unknown][] = [
    ['canais', channels.join(' e ')],
    ['whatsappConnectionId', draft.whatsappConnectionId],
    ['mailingListIds', lists.join(',')],
    ['whatsappTemplateId', draft.whatsappTemplateId],
    ['emailSubject', draft.emailSubject],
    ['janela', window],
    ['intervalo (s)', draft.sendIntervalSeconds],
    ['só dias úteis', draft.sendWeekdaysOnly ? 'sim' : null],
  ]
  const known = filled
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([label, value]) => `${label}: ${value}`)
  return `

Rascunho de campanha em andamento (já salvo; NÃO pergunte de novo o que já está aqui, pergunte só o que falta e atualize com crm_campaign_save_draft usando este campaignId): campaignId ${draft.id}, nome "${draft.name}"${known.length ? `, ${known.join('; ')}` : ''}. Se o usuário não está montando uma campanha agora, ignore.`
}

export async function campaignDraftForPrompt(
  workspaceId: string,
  now: Date = new Date(),
): Promise<string> {
  const found = await CrmCampaignRepository.findRecentDraft(
    workspaceId,
    new Date(now.getTime() - RECENT_DRAFT_MS),
  )
  return found.ok ? campaignDraftSection(found.value) : ''
}
