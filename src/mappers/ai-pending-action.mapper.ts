import type { AiPendingAction } from '@prisma/client'
import { readCampaignCard } from '@/src/lib/ai/campaign/campaign-card'
import type { AiPendingActionDTO, AiToolPreviewDTO } from '@/types/steel-ai'

function iso(date: Date | null): string | null {
  return date ? date.toISOString() : null
}

/** `result` JSON written on execution: `{ summary, target?, data? }`. */
function resultSummary(result: unknown): string | null {
  if (result && typeof result === 'object' && 'summary' in result) {
    const summary = (result as { summary: unknown }).summary
    return typeof summary === 'string' ? summary : null
  }
  return null
}

/** Campaign tools only: the executed result `data` as a chat card. */
function campaignCardOf(row: AiPendingAction) {
  if (row.status !== 'EXECUTED') return null
  const result = row.result
  if (!result || typeof result !== 'object' || !('data' in result)) return null
  return readCampaignCard(row.toolName, (result as { data: unknown }).data)
}

export function toAiPendingActionDTO(row: AiPendingAction): AiPendingActionDTO {
  const campaignCard = campaignCardOf(row)
  return {
    id: row.id,
    conversationId: row.conversationId,
    agentRunId: row.agentRunId,
    toolName: row.toolName,
    kind: row.kind,
    module: row.module,
    preview: row.preview as unknown as AiToolPreviewDTO,
    status: row.status,
    requiresDoubleConfirm: row.requiresDoubleConfirm,
    autoExecuted: row.autoExecuted,
    resultSummary: resultSummary(row.result),
    ...(campaignCard && { campaignCard }),
    error: row.error,
    expiresAt: row.expiresAt.toISOString(),
    decidedAt: iso(row.decidedAt),
    executedAt: iso(row.executedAt),
    createdAt: row.createdAt.toISOString(),
  }
}
