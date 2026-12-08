import type { CrmLeadStageEventDTO } from '@/types/crm-lead'

/**
 * What the `?revert=<historyId>` link of an "etapa alterada automaticamente"
 * notice points at, given the lead's stage history. Pure so the panel and the
 * tests read the same rules.
 */
export type RevertTarget =
  | { status: 'ready'; event: CrmLeadStageEventDTO }
  | { status: 'missing' }
  | { status: 'already-reverted'; event: CrmLeadStageEventDTO }
  | { status: 'not-revertible'; event: CrmLeadStageEventDTO }

export function resolveRevertTarget(
  events: readonly CrmLeadStageEventDTO[],
  eventId: string,
): RevertTarget {
  const event = events.find((item) => item.id === eventId)
  if (!event) return { status: 'missing' }
  if (event.revertedAt) return { status: 'already-reverted', event }
  if (event.source === 'revert') return { status: 'not-revertible', event }
  return { status: 'ready', event }
}

/** Toast copy for a link that cannot open the confirmation. */
export const REVERT_TARGET_MESSAGES = {
  missing: 'Esta movimentação não foi encontrada no histórico do lead.',
  'already-reverted': 'Esta movimentação automática já foi revertida.',
  'not-revertible': 'Esta movimentação não pode ser revertida.',
  'load-failed': 'Não foi possível carregar o histórico do lead.',
  'lead-missing': 'O lead desta movimentação não está mais na lista.',
} as const
