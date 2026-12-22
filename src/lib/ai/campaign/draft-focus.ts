import type { AiMessage } from '@prisma/client'

const CAMPAIGN_STARTERS = new Set([
  'crm_campaign_open_wizard',
  'crm_campaign_save_draft',
])

/**
 * When THIS conversation first opened the campaign card or saved a draft
 * (the draft it works on can only be born after that), or undefined when it
 * never did: a draft made in another chat is then never "in focus" here.
 */
export function campaignStartedAt(
  rows: readonly Pick<AiMessage, 'role' | 'toolCalls' | 'createdAt'>[],
): Date | undefined {
  let first: Date | undefined
  for (const row of rows) {
    if (row.role !== 'ASSISTANT' || !Array.isArray(row.toolCalls)) continue
    const starts = (row.toolCalls as { name?: unknown }[]).some(
      (call) =>
        typeof call?.name === 'string' && CAMPAIGN_STARTERS.has(call.name),
    )
    if (starts && (!first || row.createdAt < first)) first = row.createdAt
  }
  return first
}
