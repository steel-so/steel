import { AiMessageRepository } from '@/src/repositories/ai-conversation.repository'

const CAMPAIGN_STARTERS = [
  'crm_campaign_open_wizard',
  'crm_campaign_save_draft',
] as const

/**
 * When THIS conversation first opened the campaign card or saved a draft
 * (the draft it works on can only be born after that), or undefined when it
 * never did: a draft made in another chat is then never "in focus" here. The
 * conversation must belong to the user in the workspace (checked in the read).
 */
export async function campaignStartedAt(scope: {
  conversationId: string
  workspaceId: string
  userId: string
}): Promise<Date | undefined> {
  const found = await AiMessageRepository.firstToolCallAt(
    scope,
    CAMPAIGN_STARTERS,
  )
  return found.ok ? (found.value ?? undefined) : undefined
}
