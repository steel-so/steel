import { isAlwaysConfirmTool } from '@/src/lib/ai/tools/always-confirm'
import type { AiToolKind } from '@/src/lib/ai/tools/types'

export type SteelAgentToolMode = 'AUTO' | 'APPROVAL'

/**
 * How a configured tool really runs. Owner decision (2026-10-06): DELETE
 * tools always require approval, whatever was saved; READ tools never need
 * one (the mode only matters for writes). Tools on the always-confirm list
 * (ADR 0078, e.g. the Apollo import) need approval too when `toolName` is
 * given.
 */
export function effectiveToolMode(
  kind: AiToolKind | undefined,
  mode: SteelAgentToolMode,
  toolName?: string,
): SteelAgentToolMode {
  if (kind === 'DELETE') return 'APPROVAL'
  if (toolName && isAlwaysConfirmTool({ name: toolName })) return 'APPROVAL'
  return mode
}
