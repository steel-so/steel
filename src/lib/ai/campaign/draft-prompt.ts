import type { CrmCampaign } from '@prisma/client'
import { campaignStartedAt } from '@/src/lib/ai/campaign/draft-focus'
import { CrmCampaignRepository } from '@/src/repositories/crm-campaign.repository'

/** A draft untouched for longer than this is not "in progress" any more. */
const RECENT_DRAFT_MS = 24 * 60 * 60 * 1000

function audienceListIds(audience: unknown): string[] {
  const ids = (audience as { mailingListIds?: unknown } | null)?.mailingListIds
  return Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === 'string')
    : []
}

/** User text inside the system prompt: one short line, no quotes. */
function safeName(name: string): string {
  return name
    .replace(/["\n\r]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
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
    ['emailSubject', draft.emailSubject ? safeName(draft.emailSubject) : null],
    ['janela', window],
    ['intervalo (s)', draft.sendIntervalSeconds],
    ['só dias úteis', draft.sendWeekdaysOnly ? 'sim' : null],
  ]
  const known = filled
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([label, value]) => `${label}: ${value}`)
  return `

Rascunho de campanha em andamento (já salvo; NÃO pergunte de novo o que já está aqui, pergunte só o que falta e atualize com crm_campaign_save_draft usando este campaignId): campaignId ${draft.id}, nome "${safeName(draft.name)}"${known.length ? `, ${known.join('; ')}` : ''}. Para ENVIAR este rascunho quando o usuário pedir ("podemos enviar?", "dispara", "manda", "executa"), chame crm_campaign_propose_launch com campaignId ${draft.id} no mesmo turno: ela cria o cartão de confirmação; nunca mande confirmar na tela sem chamá-la nem peça o id ao usuário e, se recusar por pendências, diga o que falta. Se o usuário citar OUTRA campanha pelo nome, não use este campaignId: passe campaignName com o nome dito. Se o usuário não está montando uma campanha agora, ignore.`
}

/**
 * The draft the prompt puts in focus: the only recent one, or else the newest
 * the user created in THIS conversation (since it opened the card), so a
 * workspace with several old drafts still follows the chat's own campaign.
 */
export async function campaignDraftForPrompt(
  workspaceId: string,
  userId: string,
  now: Date = new Date(),
  conversationId?: string,
): Promise<string> {
  const found = await CrmCampaignRepository.listRecentDrafts(
    workspaceId,
    userId,
    new Date(now.getTime() - RECENT_DRAFT_MS),
  )
  if (found.ok && found.value.length === 1) {
    return campaignDraftSection(found.value[0])
  }
  // Several recent drafts: only the one made in this chat is "the" campaign.
  if (!conversationId) return ''
  const campaignStart = await campaignStartedAt({
    conversationId,
    workspaceId,
    userId,
  })
  if (!campaignStart) return ''
  const created = await CrmCampaignRepository.findNewestDraftCreatedSince(
    workspaceId,
    userId,
    campaignStart,
  )
  return created.ok ? campaignDraftSection(created.value) : ''
}
